"""Restaurant browsing, Trie search autocomplete, live DB stats, and menu management."""

from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import get_settings
from app.core.security import get_current_user, require_roles
from app.db.mongodb import get_db
from app.dsa.trie import SearchEntry
from app.models.schemas import MenuItemCreate, MenuItemUpdate
from app.services.ownership import parse_object_id
from app.services.runtime import is_sample_doc, runtime, serialize_doc


router = APIRouter(prefix="/api", tags=["Restaurants & Search"])


@router.get("/stats")
async def get_live_stats(
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """Return real database counts respecting live vs demo mode."""
    settings = get_settings()
    rest_docs = await db.restaurants.find({"is_open": True}).to_list(length=500)
    dish_docs = await db.menu_items.find({"is_available": True}).to_list(length=5000)
    if settings.is_live_mode:
        rest_docs = [r for r in rest_docs if not is_sample_doc(r)]
        dish_docs = [d for d in dish_docs if not is_sample_doc(d)]

    delivered_count = await db.orders.count_documents({"status": "Delivered"})
    online_drivers = await db.users.count_documents(
        {"role": "delivery", "driver_profile.is_available": True}
    )
    return {
        "open_kitchens": len(rest_docs),
        "available_dishes": len(dish_docs),
        "orders_delivered": delivered_count,
        "online_riders": online_drivers,
        "active_orders_in_memory": len(runtime.active_orders),
        "app_mode": settings.app_mode,
        "label": "Live Database Counts" if settings.is_live_mode else "Demo / Sample Database Counts",
    }


def _entry_to_dict(m: SearchEntry) -> dict:
    return {
        "item_id": m.item_id,
        "kind": m.kind,
        "title": m.title,
        "subtitle": m.subtitle,
        "slug": m.slug,
        "cuisine": m.cuisine,
        "image_url": m.image_url,
        "price": m.price,
    }


@router.get("/search/autocomplete")
async def autocomplete_search(
    q: str = Query(default="", min_length=1, max_length=60),
    current_user: dict = Depends(get_current_user),
):
    """Instant prefix search powered by TrailBite's in-memory SearchTrie."""
    matches = runtime.search_trie.autocomplete(q, limit=12)
    grouped = runtime.search_trie.autocomplete_grouped(q, limit_per_kind=5)
    return {
        "query": q,
        "results": [_entry_to_dict(m) for m in matches[:8]],
        "grouped": {
            "restaurants": [_entry_to_dict(m) for m in grouped["restaurants"]],
            "dishes": [_entry_to_dict(m) for m in grouped["dishes"]],
            "cuisines": [_entry_to_dict(m) for m in grouped["cuisines"]],
        },
    }


CUISINE_IMAGE_MAP: dict[str, str] = {
    "South Indian Tiffin": "/assets/images/dish-masala-dosa.webp",
    "Cafe & Coffee": "/assets/images/dish-cappuccino.webp",
    "Street Food": "/assets/images/dish-pani-puri.webp",
    "Dum Biryani": "/assets/images/dish-dum-biryani.webp",
    "Mughlai": "/assets/images/dish-kebab-platter.webp",
    "North Indian": "/assets/images/dish-dal-makhani.webp",
    "Andhra Meals": "/assets/images/dish-andhra-thali.webp",
    "Kerala": "/assets/images/dish-kerala-curry.webp",
    "Rolls & Wraps": "/assets/images/dish-kathi-roll.webp",
    "Chinese": "/assets/images/dish-momos.webp",
    "Healthy Bowls": "/assets/images/dish-buddha-bowl.webp",
    "Italian Pizza & Pasta": "/assets/images/dish-margherita-pizza.webp",
    "Burgers": "/assets/images/dish-smash-burger.webp",
    "Desserts & Ice Cream": "/assets/images/dish-rasmalai.webp",
    "Bakery": "/assets/images/dish-croissant-bakery.webp",
    "Juices & Shakes": "/assets/images/dish-mango-shake.webp",
}


@router.get("/catalogue/highlights")
async def get_catalogue_highlights(
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """Return collections, offers, cuisines, trending dishes, order-again, and curated lists."""
    is_live = get_settings().is_live_mode
    restaurants = await db.restaurants.find({}).to_list(length=200)
    if is_live:
        restaurants = [r for r in restaurants if not is_sample_doc(r)]
    rest_by_id = {str(r["_id"]): r for r in restaurants}
    open_rests = [r for r in restaurants if r.get("is_open", True)]

    top_rated = sorted(open_rests, key=lambda r: (-float(r.get("rating", 0)), -int(r.get("rating_count", 0))))[:8]
    quick_delivery = sorted(open_rests, key=lambda r: (int(r.get("delivery_time_mins", 30)), -float(r.get("rating", 0))))[:8]
    offers_for_you = [r for r in open_rests if r.get("offer_tag")][:8]

    # Unique cuisines with counts & dedicated signature dish photography
    cuisine_map: dict[str, dict] = {}
    for r in restaurants:
        for c in (r.get("cuisines") or ([r["category"]] if r.get("category") else [])):
            if c not in cuisine_map:
                cuisine_map[c] = {
                    "name": c,
                    "count": 0,
                    "image_url": CUISINE_IMAGE_MAP.get(c) or r.get("image_url", ""),
                }
            cuisine_map[c]["count"] += 1

    # Trending bestseller dishes (from non-sample pool in live mode)
    bestsellers = await db.menu_items.find({"is_bestseller": True, "is_available": True}).to_list(length=120)
    if is_live:
        bestsellers = [d for d in bestsellers if not is_sample_doc(d)]
    if not bestsellers:
        bestsellers = await db.menu_items.find({"is_available": True}).to_list(length=40)
        if is_live:
            bestsellers = [d for d in bestsellers if not is_sample_doc(d)]
    bestsellers.sort(key=lambda d: (-float(d.get("rating") or 0), int(d.get("price", 200))))
    trending_dishes = []
    seen_dish_names: set[str] = set()
    for d in bestsellers:
        rest = rest_by_id.get(str(d["restaurant_id"]))
        if not rest or d["name"] in seen_dish_names:
            continue
        seen_dish_names.add(d["name"])
        d_out = serialize_doc(d)
        d_out["restaurant_name"] = rest["name"]
        d_out["restaurant_slug"] = rest["slug"]
        d_out["delivery_time_mins"] = rest.get("delivery_time_mins", 25)
        trending_dishes.append(d_out)
        if len(trending_dishes) >= 12:
            break

    # Order again from current user's recent orders
    customer_oid = parse_object_id(current_user["id"], "user_id")
    recent_orders = (
        await db.orders.find({"customer_id": customer_oid})
        .sort("created_at", -1)
        .to_list(length=15)
    )
    order_again = []
    seen_rest_ids: set[str] = set()
    for o in recent_orders:
        rid = str(o.get("restaurant_id", ""))
        if rid and rid not in seen_rest_ids and rid in rest_by_id:
            seen_rest_ids.add(rid)
            order_again.append(rest_by_id[rid])
        if len(order_again) >= 6:
            break

    offers = await db.offers.find({"active": True}).to_list(length=20)
    collections = await db.collections.find({}).to_list(length=24)
    if is_live:
        offers = [o for o in offers if not is_sample_doc(o)]
        collections = [c for c in collections if not is_sample_doc(c)]

    return {
        "cuisines": list(cuisine_map.values()),
        "collections": serialize_doc(collections),
        "offers": serialize_doc(offers),
        "top_rated": serialize_doc(top_rated),
        "quick_delivery": serialize_doc(quick_delivery),
        "offers_for_you": serialize_doc(offers_for_you),
        "trending_dishes": trending_dishes,
        "order_again": serialize_doc(order_again),
    }


@router.get("/restaurants")
async def list_restaurants(
    category: Optional[str] = None,
    cuisine: Optional[str] = None,
    q: Optional[str] = None,
    veg_only: Optional[bool] = None,
    min_rating: Optional[float] = None,
    max_cost: Optional[int] = None,
    max_eta: Optional[int] = None,
    has_offer: Optional[bool] = None,
    sort: str = Query(default="relevance"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    docs = await db.restaurants.find({}).to_list(length=200)
    if get_settings().is_live_mode:
        docs = [d for d in docs if not is_sample_doc(d)]

    target_cuisine = (cuisine or category or "").strip()
    if target_cuisine and target_cuisine.lower() != "all":
        needle = target_cuisine.lower()
        docs = [
            d for d in docs
            if d.get("category", "").lower() == needle
            or any(str(c).lower() == needle for c in (d.get("cuisines") or []))
        ]

    if q and q.strip():
        needle = q.strip().lower()
        docs = [
            d for d in docs
            if needle in d.get("name", "").lower()
            or needle in d.get("category", "").lower()
            or needle in d.get("address", "").lower()
            or any(needle in str(c).lower() for c in (d.get("cuisines") or []))
        ]

    if veg_only:
        docs = [d for d in docs if bool(d.get("veg_only", False))]
    if min_rating is not None:
        docs = [d for d in docs if float(d.get("rating", 0)) >= min_rating]
    if max_cost is not None:
        docs = [d for d in docs if int(d.get("cost_for_two", 9999)) <= max_cost]
    if max_eta is not None:
        docs = [d for d in docs if int(d.get("delivery_time_mins", 99)) <= max_eta]
    if has_offer:
        docs = [d for d in docs if bool(d.get("offer_tag"))]

    if sort == "rating":
        docs.sort(key=lambda d: (-int(bool(d.get("is_open", True))), -float(d.get("rating", 0)), -int(d.get("rating_count", 0))))
    elif sort == "delivery_time":
        docs.sort(key=lambda d: (-int(bool(d.get("is_open", True))), int(d.get("delivery_time_mins", 30))))
    elif sort == "cost_asc":
        docs.sort(key=lambda d: (-int(bool(d.get("is_open", True))), int(d.get("cost_for_two", 400))))
    elif sort == "cost_desc":
        docs.sort(key=lambda d: (-int(bool(d.get("is_open", True))), -int(d.get("cost_for_two", 400))))
    else:
        docs.sort(key=lambda d: (-int(bool(d.get("is_open", True))), -float(d.get("rating", 0))))

    total = len(docs)
    pages = max(1, (total + limit - 1) // limit)
    start = (page - 1) * limit
    paged = docs[start : start + limit]

    return {
        "restaurants": serialize_doc(paged),
        "total": total,
        "page": page,
        "limit": limit,
        "pages": pages,
        "has_more": (start + len(paged)) < total,
    }


@router.get("/restaurants/{slug}")
async def get_restaurant_with_menu(
    slug: str,
    q: Optional[str] = None,
    veg_only: Optional[bool] = None,
    category: Optional[str] = None,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    rest = await db.restaurants.find_one({"slug": slug})
    if not rest or (get_settings().is_live_mode and is_sample_doc(rest)):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Restaurant not found.")

    all_items = await db.menu_items.find({"restaurant_id": rest["_id"]}).to_list(length=300)

    # Category summary before filtering
    cat_counts: dict[str, int] = {}
    for item in all_items:
        cat = item.get("category") or "Mains"
        cat_counts[cat] = cat_counts.get(cat, 0) + 1

    filtered = all_items
    if veg_only:
        filtered = [i for i in filtered if bool(i.get("is_veg", True))]
    if category and category.lower() != "all":
        filtered = [i for i in filtered if (i.get("category") or "").lower() == category.lower()]
    if q and q.strip():
        needle = q.strip().lower()
        filtered = [
            i for i in filtered
            if needle in i.get("name", "").lower() or needle in i.get("description", "").lower()
        ]

    # Order categories with Bestsellers first
    cat_order = ["Bestsellers", "Starters", "Soups", "Mains", "Breads", "Rice & Biryani", "Combos", "Desserts", "Beverages"]
    sorted_cats = sorted(
        [{"name": k, "count": v} for k, v in cat_counts.items()],
        key=lambda c: (cat_order.index(c["name"]) if c["name"] in cat_order else 99, c["name"]),
    )

    return {
        "restaurant": serialize_doc(rest),
        "menu": serialize_doc(filtered),
        "total_dishes": len(all_items),
        "categories": sorted_cats,
    }


@router.get("/restaurant/my-kitchens")
async def get_my_restaurants(
    current_user: dict = Depends(require_roles("restaurant", "admin")),
    db=Depends(get_db),
):
    """Return restaurants owned by the logged-in restaurant user."""
    if current_user["role"] == "admin":
        docs = await db.restaurants.find({}).to_list(length=100)
    else:
        owner_oid = parse_object_id(current_user["id"], "owner_id")
        docs = await db.restaurants.find({"owner_id": owner_oid}).to_list(length=100)
    return {"restaurants": serialize_doc(docs)}


@router.post("/restaurants/menu", status_code=status.HTTP_201_CREATED)
async def add_menu_item(
    body: MenuItemCreate,
    current_user: dict = Depends(require_roles("restaurant", "admin")),
    db=Depends(get_db),
):
    rest_oid = parse_object_id(body.restaurant_id, "restaurant_id")
    rest = await db.restaurants.find_one({"_id": rest_oid})
    if not rest:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Restaurant not found.")

    if current_user["role"] != "admin" and str(rest["owner_id"]) != current_user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage menus for your own restaurant.",
        )

    doc = {
        "restaurant_id": rest_oid,
        "name": body.name.strip(),
        "description": body.description.strip(),
        "price": round(float(body.price), 2),
        "currency": "INR",
        "category": body.category.strip(),
        "image_url": body.image_url.strip(),
        "is_veg": body.is_veg,
        "is_available": body.is_available,
        "allergens": body.allergens,
        "created_at": datetime.now(timezone.utc),
    }
    res = await db.menu_items.insert_one(doc)
    doc["_id"] = res.inserted_id

    if doc["is_available"]:
        runtime.search_trie.insert(
            SearchEntry(
                item_id=f"dish:{res.inserted_id}",
                kind="dish",
                title=doc["name"],
                subtitle=f"{rest['name']} · ₹{int(doc['price'])}",
                slug=rest["slug"],
                score=float(rest.get("rating", 4.5)) - 0.1,
            )
        )
    return {"item": serialize_doc(doc)}


@router.patch("/restaurants/menu/{item_id}")
async def update_menu_item(
    item_id: str,
    body: MenuItemUpdate,
    current_user: dict = Depends(require_roles("restaurant", "admin")),
    db=Depends(get_db),
):
    item_oid = parse_object_id(item_id, "item_id")
    item = await db.menu_items.find_one({"_id": item_oid})
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Menu item not found.")

    rest = await db.restaurants.find_one({"_id": item["restaurant_id"]})
    if not rest or (current_user["role"] != "admin" and str(rest["owner_id"]) != current_user["id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only update items belonging to your own restaurant.",
        )

    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    if not updates:
        return {"item": serialize_doc(item)}

    await db.menu_items.update_one({"_id": item_oid}, {"$set": updates})
    updated = await db.menu_items.find_one({"_id": item_oid})
    return {"item": serialize_doc(updated)}
