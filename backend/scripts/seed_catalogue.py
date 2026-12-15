"""
Template-generated large Bengaluru catalogue seeder for TrailBite.

Generates cleanly from structured cuisine/dish templates:
  - 30 fictional Bengaluru restaurants inside the road graph area across 16 cuisines
  - 20 to 40 dishes per restaurant (~800 dishes) across 6-10 categories
  - 8 offers & coupons
  - 12 curated collections

Safety:
  - Refuses to run unless `--confirm-seed` is passed explicitly.
  - Never deletes real users, real orders, or non-seeded restaurants.
  - Zero hardcoded passwords; optional partner password comes only from `.env`.
"""

import argparse
import asyncio
from datetime import datetime, timedelta, timezone
import os
import random
import sys
from pathlib import Path
from typing import Any

from bson import ObjectId

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.db.indexes import ensure_indexes
from app.db.mongodb import close_mongo_connection, connect_to_mongo


CATALOGUE_OWNER_ID = ObjectId("66f100000000000000000001")

# Bengaluru neighbourhood anchors strictly within road_graph bounds (lat 12.912..12.982, lng 77.596..77.645)
AREAS = [
    ("100ft Rd, Indiranagar", 12.9784, 77.6408),
    ("12th Main, Indiranagar", 12.9719, 77.6412),
    ("Halasuru Metro Rd", 12.9765, 77.6305),
    ("Ulsoor Lake Rd", 12.9817, 77.6215),
    ("Church St, MG Road", 12.9756, 77.6066),
    ("Richmond Circle", 12.9665, 77.5960),
    ("Domlur Flyover Rd", 12.9610, 77.6387),
    ("Ejipura Inner Rd", 12.9445, 77.6295),
    ("4th Block, Koramangala", 12.9352, 77.6245),
    ("7th Block, Koramangala", 12.9345, 77.6112),
    ("Richmond Rd, Austin Town", 12.9515, 77.6105),
    ("Sector 1, HSR Layout", 12.9121, 77.6446),
    ("Agara Ring Rd, HSR", 12.9285, 77.6430),
    ("Silk Board Cross", 12.9177, 77.6238),
]

# 30 fictional Bengaluru restaurants (zero real brand names) across 16 cuisines
RESTAURANT_BLUEPRINTS = [
    ("Tiffin Yard", "tiffin-yard", "South Indian Tiffin", ["South Indian Tiffin", "Cafe & Coffee"], True, "dish-masala-dosa.webp", 4.7, 1840, 220, 19, "Flat ₹40 OFF above ₹199", True),
    ("Filter & Ghee", "filter-and-ghee", "South Indian Tiffin", ["South Indian Tiffin", "Street Food"], True, "dish-idli-vada.webp", 4.5, 920, 240, 22, "20% OFF up to ₹60", True),
    ("Nizami Degchi", "nizami-degchi", "Dum Biryani", ["Dum Biryani", "Mughlai"], False, "dish-dum-biryani.webp", 4.6, 2310, 560, 27, "50% OFF up to ₹100", True),
    ("Copper Handi Dum", "copper-handi-dum", "Dum Biryani", ["Dum Biryani", "North Indian"], False, "auth-feast.webp", 4.4, 1480, 520, 29, "Free Raita & Gulab Jamun", True),
    ("Guntur Spice Mess", "guntur-spice-mess", "Andhra Meals", ["Andhra Meals", "Dum Biryani"], False, "dish-spicy-chicken.webp", 4.5, 1190, 480, 26, "₹75 OFF above ₹349", True),
    ("Kaveri Karavali", "kaveri-karavali", "Andhra Meals", ["Andhra Meals", "South Indian Tiffin"], False, "dish-andhra-thali.webp", 4.2, 640, 420, 31, "", True),
    ("Malabar Spice Boat", "malabar-spice-boat", "Kerala", ["Kerala", "South Indian Tiffin"], False, "dish-kerala-curry.webp", 4.6, 870, 460, 28, "20% OFF on Combos", True),
    ("Cochin Coast Kitchen", "cochin-coast-kitchen", "Kerala", ["Kerala", "Dum Biryani"], False, "dish-parotta.webp", 4.3, 510, 490, 34, "", True),
    ("Tandoor Haveli", "tandoor-haveli", "North Indian", ["North Indian", "Mughlai"], False, "dish-butter-chicken.webp", 4.6, 1650, 620, 30, "₹100 OFF above ₹499", True),
    ("Saffron Hearth", "saffron-hearth", "North Indian", ["North Indian", "Rolls & Wraps"], False, "dish-garlic-naan.webp", 4.4, 1320, 540, 24, "Free Garlic Naan on ₹399+", True),
    ("Nawab Dastarkhwan", "nawab-dastarkhwan", "Mughlai", ["Mughlai", "Dum Biryani"], False, "dish-mutton-curry.webp", 4.7, 1980, 680, 33, "30% OFF up to ₹120", True),
    ("Shahi Seekh Grill", "shahi-seekh-grill", "Mughlai", ["Mughlai", "Rolls & Wraps"], False, "dish-kebab-platter.webp", 4.1, 430, 580, 35, "", False),
    ("Red Wok Alley", "red-wok-alley", "Chinese", ["Chinese", "Street Food"], False, "dish-hakka-noodles.webp", 4.5, 1410, 450, 23, "40% OFF up to ₹80", True),
    ("Bamboo Dragon Bowl", "bamboo-dragon-bowl", "Chinese", ["Chinese", "Healthy Bowls"], False, "dish-momos.webp", 4.3, 760, 470, 26, "Free Spring Rolls on ₹449+", True),
    ("Forno Vivo Pizzeria", "forno-vivo", "Italian Pizza & Pasta", ["Italian Pizza & Pasta", "Cafe & Coffee"], False, "dish-margherita-pizza.webp", 4.7, 2140, 720, 25, "Buy 1 Get 1 Classic Pizza", True),
    ("Trattoria 100ft", "trattoria-100ft", "Italian Pizza & Pasta", ["Italian Pizza & Pasta", "Bakery"], False, "dish-pasta-alfredo.webp", 4.4, 890, 780, 32, "20% OFF above ₹599", True),
    ("Ember & Oak Burgers", "ember-and-oak", "Burgers", ["Burgers", "Italian Pizza & Pasta"], False, "hero-burger.webp", 4.8, 2620, 540, 21, "Free Loaded Fries above ₹399", True),
    ("Smash & Brioche", "smash-and-brioche", "Burgers", ["Burgers", "Juices & Shakes"], False, "dish-crispy-chicken-burger.webp", 4.3, 740, 480, 24, "₹80 OFF above ₹349", True),
    ("Greenhouse Bowls", "greenhouse-bowls", "Healthy Bowls", ["Healthy Bowls", "Juices & Shakes"], True, "dish-buddha-bowl.webp", 4.6, 1120, 520, 20, "15% OFF Clean Eats", True),
    ("Macro Plate Kitchen", "macro-plate", "Healthy Bowls", ["Healthy Bowls", "Burgers"], False, "dish-grilled-salad.webp", 4.4, 620, 560, 23, "", True),
    ("Kathi Craft Co.", "kathi-craft", "Rolls & Wraps", ["Rolls & Wraps", "North Indian"], False, "dish-kathi-roll.webp", 4.3, 980, 320, 20, "Flat ₹50 OFF on 2 Rolls", True),
    ("Wrap & Charcoal", "wrap-and-charcoal", "Rolls & Wraps", ["Rolls & Wraps", "Mughlai"], False, "dish-falafel-wrap.webp", 3.9, 340, 350, 27, "", False),
    ("Chaat Gali Corner", "chaat-gali", "Street Food", ["Street Food", "South Indian Tiffin"], True, "dish-pani-puri.webp", 4.5, 1730, 190, 18, "Flat ₹30 OFF above ₹149", True),
    ("Bazaar Bites Co.", "bazaar-bites", "Street Food", ["Street Food", "Chinese"], True, "dish-pav-bhaji.webp", 4.0, 520, 210, 22, "Free Masala Soda", True),
    ("Gelato Cloudroom", "gelato-cloudroom", "Desserts & Ice Cream", ["Desserts & Ice Cream", "Bakery"], True, "dish-gelato-icecream.webp", 4.8, 1590, 360, 19, "25% OFF on Tubs", True),
    ("Mithai & Caramel", "mithai-caramel", "Desserts & Ice Cream", ["Desserts & Ice Cream", "North Indian"], True, "dish-rasmalai.webp", 4.4, 830, 290, 24, "", True),
    ("Crumb & Glaze", "crumb-and-glaze", "Bakery", ["Bakery", "Cafe & Coffee"], True, "dish-croissant-bakery.webp", 4.6, 1050, 380, 21, "Free Brownie above ₹449", True),
    ("Ovenloom Bakehouse", "ovenloom-bakehouse", "Bakery", ["Bakery", "Desserts & Ice Cream"], True, "dish-chocolate-cake.webp", 4.2, 470, 410, 28, "", False),
    ("Third Wave Kaapi", "kaapi-roastery", "Cafe & Coffee", ["Cafe & Coffee", "Bakery"], True, "dish-cappuccino.webp", 4.7, 1890, 340, 18, "20% OFF Morning Brews", True),
    ("Pulp & Press Bar", "pulp-and-press", "Juices & Shakes", ["Juices & Shakes", "Healthy Bowls"], True, "dish-mango-shake.webp", 4.5, 690, 260, 19, "Buy 2 Shakes Get 15% OFF", True),
]

# Dish templates grouped by cuisine pool:
# (base_name, category, base_price, is_veg, spice_level, image_file, description, allergens)
CUISINE_DISH_POOLS: dict[str, list[tuple]] = {
    "South Indian Tiffin": [
        ("Ghee Roast Masala Dosa", "Bestsellers", 129, True, "Mild", "dish-masala-dosa.webp", "Crisp fermented crepe roasted in pure cow ghee with spiced potato palya.", ["Dairy"]),
        ("Podi Butter Masala Dosa", "Mains", 149, True, "Medium", "dish-masala-dosa.webp", "Roasted milagai podi dusted golden dosa served with coconut & tomato chutneys.", ["Dairy"]),
        ("Mallige Idli Vada Combo", "Bestsellers", 99, True, "Mild", "dish-idli-vada.webp", "Two cloud-soft steamed idlis paired with a crunchy medu vada and piping sambar.", []),
        ("Uddina Vada Trio", "Starters", 89, True, "Mild", "dish-idli-vada.webp", "Three golden lentil doughnuts with cracked black pepper and curry leaves.", []),
        ("Rava Onion Dosa", "Mains", 139, True, "Medium", "dish-masala-dosa.webp", "Lacy semolina crepe studded with caramelized shallots, ginger and green chilli.", []),
        ("Set Dosa with Vada Curry", "Mains", 135, True, "Medium", "dish-masala-dosa.webp", "Three spongy mini dosas paired with fragrant spiced lentil-coconut gravy.", []),
        ("Ven Pongal Ghee Bowl", "Rice & Biryani", 119, True, "Mild", "dish-veg-pulao.webp", "Peppery moong dal and rice tempered with cashews, cumin and golden ghee.", ["Dairy", "Nuts"]),
        ("Bisi Bele Bath Bowl", "Rice & Biryani", 139, True, "Medium", "dish-bisi-bele-bath.webp", "Bengaluru's classic spiced lentil-tamarind rice topped with crunchy boondi.", ["Dairy"]),
        ("Mini Tiffin Breakfast Box", "Combos", 189, True, "Mild", "dish-andhra-thali.webp", "Mini masala dosa, 1 idli, 1 vada, kesari bath and filter coffee.", ["Dairy"]),
        ("Rasam & Pepper Soup", "Soups", 79, True, "Spicy", "dish-hot-soup.webp", "Comforting roasted tomato, garlic and freshly crushed Tellicherry pepper rasam.", []),
        ("Pineapple Kesari Bath", "Desserts", 85, True, "Mild", "dish-gulab-jamun.webp", "Warm saffron-infused semolina halwa studded with roasted cashews.", ["Dairy", "Nuts"]),
        ("Degree Filter Kaapi", "Beverages", 59, True, "Mild", "dish-filter-coffee.webp", "Chikmagalur arabica decoction frothed with farm-fresh whole milk.", ["Dairy"]),
        ("Mysore Pak Crumble", "Desserts", 95, True, "Mild", "dish-gulab-jamun.webp", "Rich melt-in-mouth gram flour & ghee fudge sliced fresh.", ["Dairy"]),
        ("Spiced Buttermilk (Majjige)", "Beverages", 55, True, "Mild", "dish-buttermilk-chaas.webp", "Chilled churned curd with grated ginger, coriander and green chilli.", ["Dairy"]),
    ],
    "Dum Biryani": [
        ("Hyderabadi Chicken Dum Biryani", "Bestsellers", 329, False, "Spicy", "dish-dum-biryani.webp", "Slow-cooked aged basmati and saffron chicken layered with mint and birista.", ["Dairy"]),
        ("Mutton Nizami Dum Biryani", "Bestsellers", 449, False, "Spicy", "dish-dum-biryani.webp", "Fall-off-the-bone marinated goat shank sealed under dough in copper handi.", ["Dairy"]),
        ("Subz Zafrani Dum Biryani", "Rice & Biryani", 269, True, "Medium", "dish-veg-pulao.webp", "Charred cauliflower, paneer and baby potatoes layered with rose-water basmati.", ["Dairy"]),
        ("Chicken 65 Biryani", "Rice & Biryani", 349, False, "Spicy", "dish-dum-biryani.webp", "Crispy curry-leaf fried chicken tossed over fragrant spiced dum rice.", ["Dairy"]),
        ("Paneer Tikka Biryani", "Rice & Biryani", 299, True, "Medium", "dish-veg-pulao.webp", "Smoky tandoor-charred cottage cheese cubes folded into saffron pulao.", ["Dairy"]),
        ("Murgh Malai Kebab", "Starters", 289, False, "Mild", "dish-kebab-platter.webp", "Creamy cashew-cardamom grilled chicken morsels with mint chutney.", ["Dairy", "Nuts"]),
        ("Chicken Reshmi Shorba", "Soups", 149, False, "Mild", "dish-hot-soup.webp", "Silky slow-simmered saffron chicken broth with toasted almonds.", ["Nuts"]),
        ("Guntur Mirchi Chicken Starter", "Starters", 279, False, "Spicy", "dish-spicy-chicken.webp", "Pan-tossed boneless chicken finished with crushed red chillies and curry leaves.", []),
        ("Royal Biryani Meal Box", "Combos", 399, False, "Medium", "dish-dum-biryani.webp", "Regular biryani, 2 kebabs, mirchi ka salan, burhani raita and double ka meetha.", ["Dairy"]),
        ("Rumali Roti Pair", "Breads", 79, True, "Mild", "dish-parotta.webp", "Handkerchief-thin griddled flatbread folded warm.", ["Gluten"]),
        ("Mirchi Ka Salan & Gravy", "Mains", 129, True, "Medium", "dish-butter-chicken.webp", "Tangy peanut, sesame and tamarind accompaniment simmered slow.", ["Nuts", "Sesame"]),
        ("Shahi Gulab Jamun (2 pcs)", "Desserts", 99, True, "Mild", "dish-gulab-jamun.webp", "Khoya dumplings soaked in warm cardamom-saffron syrup.", ["Dairy"]),
        ("Badam Rose Kheer", "Desserts", 129, True, "Mild", "dish-kheer-payasam.webp", "Chilled slow-reduced rice pudding topped with slivered pistachios.", ["Dairy", "Nuts"]),
        ("Mint Chaas Cooler", "Beverages", 69, True, "Mild", "dish-buttermilk-chaas.webp", "Cooling cumin-mint buttermilk to balance fiery dum spices.", ["Dairy"]),
    ],
    "Andhra Meals": [
        ("Guntur Karam Chicken Fry", "Bestsellers", 299, False, "Spicy", "dish-spicy-chicken.webp", "Fiery Andhra pan roast coated in roasted Guntur chilli and garlic paste.", []),
        ("Gongura Mutton Curry", "Mains", 389, False, "Spicy", "dish-mutton-curry.webp", "Tangy sorrel leaf gravy simmered with tender bone-in mutton.", []),
        ("Classic Andhra Veg Bhojanam", "Bestsellers", 249, True, "Medium", "dish-andhra-thali.webp", "Pappu, sambar, rasam, vankaya fry, gongura pickle, papad, rice and sweet.", ["Dairy"]),
        ("Natu Kodi Pulao", "Rice & Biryani", 349, False, "Spicy", "dish-dum-biryani.webp", "Fragrant seeraga samba rice cooked with country-style spiced chicken.", []),
        ("Pesarattu Upma", "Mains", 139, True, "Mild", "dish-masala-dosa.webp", "Green moong dal crisp crepe stuffed with ginger-jeera rava upma.", []),
        ("Chilli Baby Corn Roast", "Starters", 209, True, "Spicy", "dish-manchurian.webp", "Crunchy baby corn tossed with Andhra spice podi and curry leaves.", []),
        ("Royyala Vepudu (Spiced Prawns)", "Starters", 369, False, "Spicy", "dish-kebab-platter.webp", "Coastal Andhra shallow-fried prawns with black pepper and shallots.", ["Shellfish"]),
        ("Ulava Charu Tomato Soup", "Soups", 119, True, "Medium", "dish-tomato-soup.webp", "Earthy horse-gram and roasted garlic spiced broth.", []),
        ("Executive Non-Veg Thali", "Combos", 339, False, "Spicy", "dish-andhra-thali.webp", "Rice, chicken fry, mutton curry, pappu, rasam, curd and bobbatlu.", ["Dairy"]),
        ("Jonna Rotte (2 pcs)", "Breads", 89, True, "Mild", "dish-parotta.webp", "Rustic sorghum flatbread puffed over glowing embers.", []),
        ("Pootharekulu Crisp Sweet", "Desserts", 119, True, "Mild", "dish-gulab-jamun.webp", "Delicate paper-thin rice wafer rolled with jaggery and ghee.", ["Dairy", "Nuts"]),
        ("Nannari Lemon Fizz", "Beverages", 79, True, "Mild", "dish-fresh-juice.webp", "Chilled sarsaparilla root cooler with crushed ice and lime.", []),
    ],
    "Kerala": [
        ("Malabar Parotta & Beef/Pepper Roast", "Bestsellers", 279, False, "Spicy", "dish-parotta.webp", "Two flaky layered parottas paired with slow-caramelized black pepper roast.", ["Gluten"]),
        ("Appam with Vegetable Stew", "Bestsellers", 219, True, "Mild", "dish-kerala-curry.webp", "Two lacy hopper bowls with velvety coconut-milk cardamom vegetable stew.", []),
        ("Kerala Fish Moilee", "Mains", 349, False, "Mild", "dish-kerala-curry.webp", "Seer fish poached gently in turmeric, ginger and first-press coconut milk.", ["Fish"]),
        ("Thalassery Chicken Biryani", "Rice & Biryani", 319, False, "Medium", "dish-dum-biryani.webp", "Aromatic khaima rice cooked with roasted cashews, raisins and Malabar masala.", ["Dairy", "Nuts"]),
        ("Nadan Kozhi Varutharacha", "Mains", 289, False, "Spicy", "dish-butter-chicken.webp", "Roasted-coconut spiced chicken curry finished with fresh curry leaves.", []),
        ("Banana Chips & Pazham Pori", "Starters", 109, True, "Mild", "dish-samosa-kachori.webp", "Crisp Nendran plantain fritters served hot with coconut chutney.", []),
        ("Puttu & Kadala Curry", "Combos", 189, True, "Medium", "dish-andhra-thali.webp", "Steamed coconut-rice cylinders with spiced black chickpea curry.", []),
        ("Pepper Rasam Bowl", "Soups", 95, True, "Medium", "dish-hot-soup.webp", "Warm tamarind, curry leaf and Tellicherry peppercorn broth.", []),
        ("Flaky Malabar Parotta (2 pcs)", "Breads", 79, True, "Mild", "dish-parotta.webp", "Hand-tossed, layered and griddle-charred till golden crisp.", ["Gluten"]),
        ("Ada Pradhaman Payasam", "Desserts", 139, True, "Mild", "dish-kheer-payasam.webp", "Jaggery, coconut milk and rice-flake pudding topped with fried cashews.", ["Nuts"]),
        ("Kulukki Sarbath", "Beverages", 89, True, "Mild", "dish-iced-tea.webp", "Shaken basil-seed lime cooler with green chilli sparkle.", []),
    ],
    "North Indian": [
        ("Old Delhi Butter Chicken", "Bestsellers", 349, False, "Mild", "dish-butter-chicken.webp", "Charcoal-grilled chicken tikka simmered in velvety tomato-fenugreek makhani gravy.", ["Dairy"]),
        ("Paneer Lababdar", "Bestsellers", 299, True, "Medium", "dish-paneer-tikka.webp", "Soft cottage cheese tossed in rich spiced onion-tomato cashew gravy.", ["Dairy", "Nuts"]),
        ("24-Hour Dal Makhani", "Mains", 269, True, "Mild", "dish-dal-makhani.webp", "Black urad lentils slow-simmered overnight with butter and fresh cream.", ["Dairy"]),
        ("Smoky Paneer Tikka Platter", "Starters", 279, True, "Medium", "dish-kebab-platter.webp", "Yogurt-marinated paneer cubes charred with bell peppers in clay tandoor.", ["Dairy"]),
        ("Chur Chur Garlic Naan", "Breads", 79, True, "Mild", "dish-garlic-naan.webp", "Blistered tandoor naan brushed with roasted garlic butter.", ["Gluten", "Dairy"]),
        ("Tandoori Lachha Paratha", "Breads", 69, True, "Mild", "dish-parotta.webp", "Crispy multi-layered whole-wheat flatbread with carom seeds.", ["Gluten", "Dairy"]),
        ("Jeera Basmati Pulao", "Rice & Biryani", 179, True, "Mild", "dish-veg-pulao.webp", "Long-grain basmati tempered with toasted cumin and ghee.", ["Dairy"]),
        ("Tamatar Dhania Shorba", "Soups", 129, True, "Mild", "dish-tomato-soup.webp", "Charred vine-tomato and coriander broth served with crisp bread croutons.", ["Gluten"]),
        ("Royal North Indian Thali", "Combos", 329, True, "Medium", "dish-andhra-thali.webp", "Dal makhani, paneer curry, 2 butter naans, jeera rice, raita & gulab jamun.", ["Dairy", "Gluten"]),
        ("Kesar Rasmalai (2 pcs)", "Desserts", 139, True, "Mild", "dish-rasmalai.webp", "Soft cottage-cheese patties chilled in saffron-pistachio milk.", ["Dairy", "Nuts"]),
        ("Punjabi Mango Lassi", "Beverages", 119, True, "Mild", "dish-mango-shake.webp", "Thick hand-churned yogurt smoothie blended with Alphonso mango.", ["Dairy"]),
    ],
    "Mughlai": [
        ("Galouti Kebab & Ulta Tawa Paratha", "Bestsellers", 349, False, "Medium", "dish-kebab-platter.webp", "Melt-in-mouth smoked lamb patties infused with 28 potli spices.", ["Gluten", "Dairy"]),
        ("Murgh Musallam Gravy", "Mains", 389, False, "Medium", "dish-butter-chicken.webp", "Rich saffron, almond and boiled egg royal Mughal chicken curry.", ["Dairy", "Nuts"]),
        ("Lucknowi Mutton Korma", "Mains", 429, False, "Medium", "dish-mutton-curry.webp", "Velvety braised mutton with browned onions, kewra and cardamom.", ["Dairy", "Nuts"]),
        ("Paneer Zafrani Tikka", "Starters", 289, True, "Mild", "dish-paneer-tikka.webp", "Saffron-cream marinated cottage cheese skewers grilled over charcoal.", ["Dairy"]),
        ("Badam Murgh Shorba", "Soups", 159, False, "Mild", "dish-hot-soup.webp", "Spiced almond and chicken essence finished with nutmeg.", ["Nuts"]),
        ("Sheermal Saffron Flatbread", "Breads", 95, True, "Mild", "dish-garlic-naan.webp", "Slightly sweet saffron-glazed Mughlai flatbread.", ["Gluten", "Dairy"]),
        ("Awadhi Yakhni Pulao", "Rice & Biryani", 339, False, "Mild", "dish-dum-biryani.webp", "Fragrant spiced stock-infused basmati rice with tender chicken.", ["Dairy"]),
        ("Dastarkhwan Feast Combo", "Combos", 479, False, "Medium", "dish-andhra-thali.webp", "2 seekh kebabs, mutton korma, 2 sheermal rotis & shahi tukda.", ["Dairy", "Gluten", "Nuts"]),
        ("Shahi Tukda", "Desserts", 149, True, "Mild", "dish-gulab-jamun.webp", "Ghee-toasted brioche drenched in saffron rabri and rose petals.", ["Dairy", "Gluten", "Nuts"]),
        ("Rose Pistachio Thandai", "Beverages", 129, True, "Mild", "dish-mango-shake.webp", "Chilled almond, melon-seed, fennel and rose milk elixir.", ["Dairy", "Nuts"]),
    ],
    "Chinese": [
        ("Chilli Garlic Hakka Noodles", "Bestsellers", 229, True, "Spicy", "dish-hakka-noodles.webp", "Wok-tossed smoky noodles with charred scallions, cabbage and roasted garlic.", ["Gluten", "Soy"]),
        ("Crispy Kung Pao Chicken", "Bestsellers", 289, False, "Spicy", "dish-manchurian.webp", "Wok-seared chicken with roasted peanuts, bell peppers and dried chillies.", ["Nuts", "Soy"]),
        ("Steamed Himalayan Dimsum (6 pcs)", "Starters", 199, True, "Medium", "dish-momos.webp", "Delicate pleated dumplings served with fiery house chilli oil.", ["Gluten", "Soy"]),
        ("Schezwan Burnt Garlic Fried Rice", "Rice & Biryani", 239, True, "Spicy", "dish-fried-rice.webp", "High-flame wok fried rice finished with crisp fried garlic bits.", ["Soy"]),
        ("Hot & Sour Bamboo Soup", "Soups", 139, True, "Spicy", "dish-hot-soup.webp", "Silky dark-soy broth packed with shiitake mushrooms and tofu.", ["Soy"]),
        ("Veg Manchurian Gravy Bowl", "Mains", 249, True, "Medium", "dish-manchurian.webp", "Crisp vegetable balls simmered in ginger-scallion soy glaze.", ["Gluten", "Soy"]),
        ("Pan-Seared Bao & Noodles Combo", "Combos", 319, True, "Medium", "dish-hakka-noodles.webp", "Two steamed buns paired with classic vegetable Hakka noodles.", ["Gluten", "Soy"]),
        ("Honey Chilli Lotus Stem", "Starters", 249, True, "Medium", "dish-manchurian.webp", "Crunchy sliced lotus root tossed in sesame, honey and chilli.", ["Sesame"]),
        ("Darsaan with Vanilla Scoop", "Desserts", 159, True, "Mild", "dish-gelato-icecream.webp", "Honey-glazed crisp noodle ribbons with cold vanilla gelato.", ["Dairy", "Gluten", "Sesame"]),
        ("Iced Peach Oolong Tea", "Beverages", 119, True, "Mild", "dish-iced-tea.webp", "Cold-brewed roasted oolong shaken with ripe peach nectar.", []),
    ],
    "Italian Pizza & Pasta": [
        ("San Marzano Margherita (11\")", "Bestsellers", 349, True, "Mild", "dish-margherita-pizza.webp", "Wood-fired sourdough crust, crushed plum tomatoes, fresh mozzarella & basil.", ["Gluten", "Dairy"]),
        ("Smoky Pepperoni & Hot Honey", "Bestsellers", 489, False, "Medium", "dish-pepperoni-pizza.webp", "24-hour fermented Neapolitan pie topped with crisp pepperoni and chilli honey.", ["Gluten", "Dairy"]),
        ("Truffle Mushroom Fettuccine", "Mains", 389, True, "Mild", "dish-pasta-alfredo.webp", "Silky parmesan cream sauce with sautéed cremini mushrooms and thyme.", ["Gluten", "Dairy"]),
        ("Arrabbiata Penne Bowl", "Mains", 319, True, "Spicy", "dish-pasta-alfredo.webp", "Fiery garlic, olive oil and Calabrian chilli tomato sauce with olives.", ["Gluten"]),
        ("Burrata Pull-Apart Garlic Bread", "Starters", 219, True, "Mild", "dish-garlic-bread.webp", "Herb-roasted sourdough topped with melted mozzarella and confit garlic.", ["Gluten", "Dairy"]),
        ("Roasted Tomato Basil Bisque", "Soups", 179, True, "Mild", "dish-tomato-soup.webp", "Velvety oven-roasted tomato soup with herbed sourdough croutons.", ["Gluten", "Dairy"]),
        ("Pizza & Cooler Date Combo", "Combos", 549, True, "Mild", "dish-margherita-pizza.webp", "One 11-inch pizza, cheesy garlic breadsticks and 2 sparkling coolers.", ["Gluten", "Dairy"]),
        ("Classic Espresso Tiramisu", "Desserts", 239, True, "Mild", "dish-tiramisu.webp", "Mascarpone mousse layered over Chikmagalur espresso-soaked sponge.", ["Dairy", "Gluten"]),
        ("Sparkling Sicilian Lemonade", "Beverages", 139, True, "Mild", "dish-iced-tea.webp", "Fresh pressed lemon, rosemary sprig and chilled soda.", []),
    ],
    "Burgers": [
        ("Double Smashed Ember Burger", "Bestsellers", 319, False, "Medium", "dish-smash-burger.webp", "Two crisp-edged patties, aged cheddar, charred onions & smoky ember glaze on brioche.", ["Gluten", "Dairy"]),
        ("Nashville Crispy Chicken Burger", "Bestsellers", 299, False, "Spicy", "dish-crispy-chicken-burger.webp", "Buttermilk fried chicken thigh brushed with chilli oil and pickles.", ["Gluten", "Dairy"]),
        ("Truffle Shroom & Swiss Smash", "Mains", 269, True, "Mild", "dish-smash-burger.webp", "Seared portobello-potato patty with melted Swiss and roasted garlic aioli.", ["Gluten", "Dairy"]),
        ("Truffle Parmesan Fries", "Starters", 169, True, "Mild", "dish-loaded-fries.webp", "Hand-cut twice-fried potatoes tossed in truffle oil and parmesan snow.", ["Dairy"]),
        ("Peri-Peri Loaded Fries", "Starters", 189, True, "Spicy", "dish-loaded-fries.webp", "Golden fries topped with warm cheese sauce and fiery peri-peri dust.", ["Dairy"]),
        ("Burger, Fries & Shake Meal", "Combos", 419, False, "Medium", "dish-smash-burger.webp", "Single smash burger, salted fries and classic Belgian chocolate shake.", ["Gluten", "Dairy"]),
        ("Corn & Jalapeno Chowder", "Soups", 149, True, "Medium", "dish-hot-soup.webp", "Creamy sweetcorn soup with pickled jalapenos.", ["Dairy"]),
        ("Salted Caramel Brownie Sundae", "Desserts", 179, True, "Mild", "dish-brownie.webp", "Warm fudgy brownie topped with vanilla bean gelato.", ["Dairy", "Gluten"]),
        ("Belgian Dark Choc Thickshake", "Beverages", 179, True, "Mild", "dish-choco-shake.webp", "Rich 70% dark chocolate spun thick with cold cream.", ["Dairy"]),
    ],
    "Healthy Bowls": [
        ("Quinoa & Charred Paneer Buddha Bowl", "Bestsellers", 299, True, "Mild", "dish-buddha-bowl.webp", "Tri-colour quinoa, harissa chickpeas, avocado, edamame and tahini dressing.", ["Sesame", "Dairy"]),
        ("Peri-Peri Grilled Chicken Macro Bowl", "Bestsellers", 339, False, "Medium", "dish-grilled-salad.webp", "Herb-grilled chicken breast, brown rice, sweet corn salsa & cucumber.", []),
        ("Teriyaki Tofu & Edamame Bowl", "Mains", 289, True, "Mild", "dish-buddha-bowl.webp", "Pan-seared tofu glazed in ginger tamari with steamed greens and sesame rice.", ["Soy", "Sesame"]),
        ("Mediterranean Falafel Hummus Plate", "Starters", 239, True, "Mild", "dish-falafel-wrap.webp", "Baked herb falafels with creamy beetroot hummus and pita crisps.", ["Gluten", "Sesame"]),
        ("Green Detox Spinach Broccoli Soup", "Soups", 169, True, "Mild", "dish-hot-soup.webp", "Cold-pressed greens simmered lightly with roasted pumpkin seeds.", []),
        ("Lean Protein Duo Box", "Combos", 389, False, "Mild", "dish-grilled-salad.webp", "Grilled chicken macro bowl paired with cold-pressed ABC vitality juice.", []),
        ("Chia & Berry Parfait Cup", "Desserts", 169, True, "Mild", "dish-gelato-icecream.webp", "Overnight coconut chia layered with blueberry compote and granola.", ["Nuts"]),
        ("Cold-Pressed ABC Booster", "Beverages", 149, True, "Mild", "dish-fresh-juice.webp", "Apple, beetroot, carrot and fresh ginger pressed to order.", []),
    ],
    "Rolls & Wraps": [
        ("Double Egg Chicken Tikka Kathi", "Bestsellers", 219, False, "Medium", "dish-kathi-roll.webp", "Flaky lachha paratha wrapped around smoky chicken tikka, pickled onions & mint chutney.", ["Gluten", "Egg"]),
        ("Smoky Paneer Bhurji Wrap", "Bestsellers", 189, True, "Medium", "dish-kathi-roll.webp", "Spiced crumbled cottage cheese tucked in warm flatbread with green chutney.", ["Gluten", "Dairy"]),
        ("Lebanese Falafel & Garlic Toum Wrap", "Mains", 199, True, "Mild", "dish-falafel-wrap.webp", "Crispy chickpea falafels, pickled turnips & whipped garlic spread in pita.", ["Gluten", "Sesame"]),
        ("Mutton Seekh Rumali Roll", "Mains", 259, False, "Spicy", "dish-kathi-roll.webp", "Charcoal-grilled spiced mutton seekh wrapped tight with laccha pyaaz.", ["Gluten"]),
        ("Crispy Loaded Potato Bites", "Starters", 119, True, "Medium", "dish-loaded-fries.webp", "Crunchy spiced potato nuggets with chipotle mayo dip.", ["Dairy"]),
        ("Twin Kathi Roll Combo", "Combos", 349, True, "Medium", "dish-kathi-roll.webp", "Any two signature veg rolls plus two mint masala coolers.", ["Gluten", "Dairy"]),
        ("Chilled Mango Phirni", "Desserts", 109, True, "Mild", "dish-kheer-payasam.webp", "Earthenware pot set sweet rice cream with mango pulp.", ["Dairy"]),
        ("Masala Nimbu Shikanji", "Beverages", 69, True, "Mild", "dish-iced-tea.webp", "Tangy black-salt cumin lime soda chilled to beat Bengaluru heat.", []),
    ],
    "Street Food": [
        ("Mumbai Masala Pav Bhaji", "Bestsellers", 159, True, "Medium", "dish-pav-bhaji.webp", "Slow-mashed spiced vegetable bhaji with Amul butter & 2 toasted pavs.", ["Dairy", "Gluten"]),
        ("6-Piece Crisp Pani Puri Kit", "Bestsellers", 89, True, "Spicy", "dish-pani-puri.webp", "Crisp puris packed separately with spiced potato, sweet tamarind & fiery mint water.", ["Gluten"]),
        ("Punjabi Samosa Chaat", "Starters", 119, True, "Medium", "dish-samosa-kachori.webp", "Crushed crisp samosas topped with chana, whipped curd, sev & chutneys.", ["Gluten", "Dairy"]),
        ("Dahi Papdi Chaat", "Mains", 115, True, "Mild", "dish-pani-puri.webp", "Crunchy wheat crisps drenched in chilled sweet yogurt and pomegranate.", ["Gluten", "Dairy"]),
        ("Aloo Tikki Ragda Plate", "Mains", 129, True, "Medium", "dish-samosa-kachori.webp", "Crisp griddled potato patties over spiced white-pea gravy.", []),
        ("Street Food Sampler Box", "Combos", 239, True, "Medium", "dish-pani-puri.webp", "1 samosa chaat, 1 pani puri kit, 1 pav bhaji & 1 masala soda.", ["Gluten", "Dairy"]),
        ("Warm Jalebi & Rabri", "Desserts", 119, True, "Mild", "dish-jalebi-rabri.webp", "Crisp saffron-syrup spirals paired with chilled thickened milk.", ["Dairy", "Gluten"]),
        ("Kala Khatta Gola Soda", "Beverages", 65, True, "Mild", "dish-fresh-juice.webp", "Nostalgic kokum-jamun fizz over crushed ice.", []),
    ],
    "Desserts & Ice Cream": [
        ("Belgian Dark Truffle Cake", "Bestsellers", 189, True, "Mild", "dish-chocolate-cake.webp", "Three-layer moist cocoa sponge layered with silky 64% dark chocolate ganache.", ["Dairy", "Gluten"]),
        ("Madagascar Vanilla & Biscoff Tub", "Bestsellers", 279, True, "Mild", "dish-gelato-icecream.webp", "Small-batch slow-churned gelato swirled with spiced lotus biscuit butter.", ["Dairy", "Gluten"]),
        ("Salted Caramel Hazelnut Gelato", "Mains", 169, True, "Mild", "dish-gelato-icecream.webp", "Double scoop Italian-style roasted Piedmont hazelnut gelato.", ["Dairy", "Nuts"]),
        ("Warm Gulab Jamun Sundae", "Mains", 159, True, "Mild", "dish-gulab-jamun.webp", "Hot syrupy jamuns topped with cardamom vanilla ice cream.", ["Dairy"]),
        ("Pistachio Kulfi Falooda", "Beverages", 169, True, "Mild", "dish-gelato-icecream.webp", "Rose syrup, vermicelli, basil seeds & hand-cut pistachio kulfi.", ["Dairy", "Nuts"]),
        ("Dessert Tasting Flight", "Combos", 329, True, "Mild", "dish-chocolate-cake.webp", "Dark chocolate truffle slice, hazelnut scoop & warm brownie.", ["Dairy", "Gluten", "Nuts"]),
        ("Baked Basque Cheesecake", "Desserts", 229, True, "Mild", "dish-cheesecake.webp", "Caramelized top with custardy cream-cheese center.", ["Dairy", "Gluten"]),
    ],
    "Bakery": [
        ("French Butter Croissant", "Bestsellers", 139, True, "Mild", "dish-croissant-bakery.webp", "27-layer laminated puff pastry baked golden with Normandy-style butter.", ["Dairy", "Gluten"]),
        ("Pain au Chocolat", "Bestsellers", 165, True, "Mild", "dish-croissant-bakery.webp", "Flaky viennoiserie wrapped around two dark couverture batons.", ["Dairy", "Gluten"]),
        ("Roasted Garlic Herb Focaccia", "Breads", 179, True, "Mild", "dish-garlic-bread.webp", "Olive-oil dimpled sourdough loaf topped with rosemary and sea salt.", ["Gluten"]),
        ("Walnut Fudge Brownie", "Desserts", 139, True, "Mild", "dish-brownie.webp", "Crackly top, dense gooey cocoa center studded with toasted walnuts.", ["Dairy", "Gluten", "Nuts"]),
        ("Cinnamon Swirl Brioche", "Mains", 149, True, "Mild", "dish-croissant-bakery.webp", "Pillowy baked roll glazed with brown-butter vanilla icing.", ["Dairy", "Gluten"]),
        ("Morning Baker's Box", "Combos", 299, True, "Mild", "dish-croissant-bakery.webp", "Butter croissant, walnut brownie and fresh flat white coffee.", ["Dairy", "Gluten", "Nuts"]),
        ("Artisan Cold Brew Bottle", "Beverages", 159, True, "Mild", "dish-cappuccino.webp", "18-hour steeped estate coffee ready to pour over ice.", []),
    ],
    "Cafe & Coffee": [
        ("Chikmagalur Flat White", "Bestsellers", 159, True, "Mild", "dish-cappuccino.webp", "Double ristretto from shade-grown estates folded into micro-foamed milk.", ["Dairy"]),
        ("Hazelnut Iced Latte", "Bestsellers", 189, True, "Mild", "dish-cappuccino.webp", "Chilled double espresso shaken over ice with roasted hazelnut & oat/dairy milk.", ["Dairy", "Nuts"]),
        ("Cinnamon Cortado", "Beverages", 145, True, "Mild", "dish-filter-coffee.webp", "Equal parts bold espresso and warm silky milk dusted with Ceylon cinnamon.", ["Dairy"]),
        ("Truffle Scrambled Brioche Toast", "Mains", 229, False, "Mild", "dish-garlic-bread.webp", "Fluffy butter-scrambled eggs over toasted sourdough with chives.", ["Dairy", "Egg", "Gluten"]),
        ("Almond Frangipane Croissant", "Starters", 179, True, "Mild", "dish-croissant-bakery.webp", "Twice-baked croissant filled with sweet roasted almond cream.", ["Dairy", "Gluten", "Nuts"]),
        ("Cafe Workday Combo", "Combos", 299, True, "Mild", "dish-cappuccino.webp", "Hot flat white paired with warm Pain au Chocolat.", ["Dairy", "Gluten"]),
        ("Tiramisu Jar", "Desserts", 209, True, "Mild", "dish-tiramisu.webp", "Espresso-dipped sponge and mascarpone dusted with dark cocoa.", ["Dairy", "Gluten"]),
    ],
    "Juices & Shakes": [
        ("Alphonso Mango Thickshake", "Bestsellers", 169, True, "Mild", "dish-mango-shake.webp", "Sun-ripened Ratnagiri Alphonso mangoes spun with creamy gelato.", ["Dairy"]),
        ("Valencia Orange Cold-Press", "Bestsellers", 129, True, "Mild", "dish-fresh-juice.webp", "Zero added sugar, 100% pure cold-pressed citrus.", []),
        ("Belgian Oreo Crunch Shake", "Beverages", 179, True, "Mild", "dish-choco-shake.webp", "Crushed chocolate wafers spun with cold cream and fudge drizzle.", ["Dairy", "Gluten"]),
        ("Watermelon Mint Hydrator", "Beverages", 99, True, "Mild", "dish-fresh-juice.webp", "Cold watermelon juice muddled with garden mint and lime.", []),
        ("Peanut Butter Banana Smoothie", "Mains", 179, True, "Mild", "dish-mango-shake.webp", "Roasted peanut butter, ripe Yelakki bananas, dates & protein milk.", ["Dairy", "Nuts"]),
        ("Immunity Duo Combo", "Combos", 239, True, "Mild", "dish-fresh-juice.webp", "Any 2 cold-pressed bottles packed chilled for your workday.", []),
        ("Fresh Fruit Cream Bowl", "Desserts", 159, True, "Mild", "dish-gelato-icecream.webp", "Seasonal diced fruits folded in lightly sweetened whipped cream.", ["Dairy"]),
    ],
}

VARIANTS = [
    ("Chef's Special", 1.15, "Slow-finished chef house recipe with extra garnish."),
    ("Homestyle", 0.92, "Lighter homestyle preparation using balanced spices."),
    ("Smoky Roasted", 1.1, "Finished over flame for deep charred aroma."),
    ("Classic", 1.0, "Prepared fresh to order using traditional aromatics."),
    ("Double", 1.25, "Generous hearty portion crafted for bigger appetites."),
    ("Mini Portion", 0.72, "Light solo serving ideal as a side or snack."),
    ("Pepper-Spiced", 1.05, "Cracked Tellicherry black pepper kick added to order."),
    ("Royal", 1.22, "Enriched with roasted nuts, ghee and aromatic saffron."),
]

OFFERS_DATA = [
    {"code": "WELCOME50", "description": "50% OFF up to ₹100 on your very first TrailBite order.", "type": "percent", "value": 50, "max_discount": 100, "min_order": 199, "usage_limit": 2000, "per_user_limit": 1, "first_order_only": True, "cuisine": None, "badge_text": "50% OFF FIRST ORDER", "title": "50% OFF up to ₹100", "active": True},
    {"code": "FLAT75", "description": "Flat ₹75 OFF on orders above ₹399 across all kitchens.", "type": "flat", "value": 75, "max_discount": 75, "min_order": 399, "usage_limit": 2000, "per_user_limit": 3, "first_order_only": False, "cuisine": None, "badge_text": "₹75 OFF", "title": "Flat ₹75 OFF above ₹399", "active": True},
    {"code": "FREEDEL", "description": "Free delivery up to ₹60 on orders above ₹299.", "type": "delivery", "value": 60, "max_discount": 60, "min_order": 299, "usage_limit": 2000, "per_user_limit": 5, "first_order_only": False, "cuisine": None, "badge_text": "FREE DELIVERY", "title": "Free Delivery above ₹299", "active": True},
    {"code": "BIRYANI20", "description": "20% OFF up to ₹120 exclusively on Dum Biryani kitchens.", "type": "percent", "value": 20, "max_discount": 120, "min_order": 299, "usage_limit": 1000, "per_user_limit": 2, "first_order_only": False, "cuisine": "Dum Biryani", "badge_text": "20% OFF BIRYANI", "title": "20% OFF Dum Biryani", "active": True},
    {"code": "WEEKEND15", "description": "15% OFF up to ₹150 on weekend feasts above ₹499.", "type": "percent", "value": 15, "max_discount": 150, "min_order": 499, "usage_limit": 1500, "per_user_limit": 3, "first_order_only": False, "cuisine": None, "badge_text": "15% OFF", "title": "15% OFF up to ₹150", "active": True},
    {"code": "TIFFIN40", "description": "Flat ₹40 OFF on South Indian Tiffin above ₹179.", "type": "flat", "value": 40, "max_discount": 40, "min_order": 179, "usage_limit": 1000, "per_user_limit": 3, "first_order_only": False, "cuisine": "South Indian Tiffin", "badge_text": "₹40 OFF TIFFIN", "title": "Flat ₹40 OFF Tiffin", "active": True},
    {"code": "BOWL75", "description": "₹75 OFF Healthy Bowls above ₹299.", "type": "flat", "value": 75, "max_discount": 75, "min_order": 299, "usage_limit": 1000, "per_user_limit": 2, "first_order_only": False, "cuisine": "Healthy Bowls", "badge_text": "₹75 OFF BOWLS", "title": "₹75 OFF Healthy Bowls", "active": True},
    {"code": "LATE100", "description": "₹100 OFF late night orders above ₹449.", "type": "flat", "value": 100, "max_discount": 100, "min_order": 449, "usage_limit": 1000, "per_user_limit": 2, "first_order_only": False, "cuisine": None, "badge_text": "₹100 OFF", "title": "₹100 OFF above ₹449", "active": True},
]

COLLECTIONS_DATA = [
    {"slug": "biryani-under-300", "title": "Biryani under ₹300", "subtitle": "Dum-cooked rice feasts that fit your budget", "tag": "BUDGET FEAST", "filter_params": {"cuisine": "Dum Biryani", "max_cost": 550}, "image_url": "/assets/images/dish-dum-biryani.webp"},
    {"slug": "late-night-cravings", "title": "Late night cravings", "subtitle": "Burgers, wood-fired pies & loaded rolls", "tag": "AFTER HOURS", "filter_params": {"cuisine": "Burgers", "sort": "rating"}, "image_url": "/assets/images/dish-smash-burger.webp"},
    {"slug": "healthy-picks", "title": "Healthy picks", "subtitle": "High-protein bowls & cold-pressed juices", "tag": "CLEAN EATS", "filter_params": {"cuisine": "Healthy Bowls"}, "image_url": "/assets/images/dish-buddha-bowl.webp"},
    {"slug": "sweet-tooth", "title": "Sweet tooth", "subtitle": "Artisan gelato, truffle cakes & warm jamuns", "tag": "DESSERTS", "filter_params": {"cuisine": "Desserts & Ice Cream"}, "image_url": "/assets/images/dish-chocolate-cake.webp"},
    {"slug": "south-indian-mornings", "title": "South Indian mornings", "subtitle": "Ghee roast dosas, mallige idli & degree kaapi", "tag": "TIFFIN", "filter_params": {"cuisine": "South Indian Tiffin"}, "image_url": "/assets/images/dish-masala-dosa.webp"},
    {"slug": "top-rated-bengaluru", "title": "Top rated 4.4★+", "subtitle": "Highest-loved neighbourhood kitchens", "tag": "CROWD FAVS", "filter_params": {"min_rating": 4.4, "sort": "rating"}, "image_url": "/assets/images/dish-butter-chicken.webp"},
    {"slug": "quick-delivery-25", "title": "Fast under 25 mins", "subtitle": "Piping hot meals nearby right now", "tag": "EXPRESS", "filter_params": {"max_eta": 25, "sort": "delivery_time"}, "image_url": "/assets/images/dish-kathi-roll.webp"},
    {"slug": "pure-veg-kitchens", "title": "Pure veg kitchens", "subtitle": "100% vegetarian restaurants across Bengaluru", "tag": "PURE VEG", "filter_params": {"veg_only": True}, "image_url": "/assets/images/dish-andhra-thali.webp"},
    {"slug": "wood-fired-italian", "title": "Wood-fired & cheesy", "subtitle": "Neapolitan sourdough crusts & creamy pasta", "tag": "ITALIAN", "filter_params": {"cuisine": "Italian Pizza & Pasta"}, "image_url": "/assets/images/dish-margherita-pizza.webp"},
    {"slug": "spicy-andhra-kerala", "title": "Fiery coastal & Andhra", "subtitle": "Guntur chillies, Malabar parotta & pepper roast", "tag": "SPICE TRAIL", "filter_params": {"cuisine": "Andhra Meals"}, "image_url": "/assets/images/dish-spicy-chicken.webp"},
    {"slug": "bakery-and-coffee", "title": "Filter coffee & bakes", "subtitle": "Flaky croissants & Chikmagalur estate roasts", "tag": "CAFE", "filter_params": {"cuisine": "Cafe & Coffee"}, "image_url": "/assets/images/dish-cappuccino.webp"},
    {"slug": "chaat-street-bites", "title": "Chaat & street bites", "subtitle": "Crisp pani puri, pav bhaji & sizzling wok bowls", "tag": "STREET", "filter_params": {"cuisine": "Street Food"}, "image_url": "/assets/images/dish-pani-puri.webp"},
]


def _pick_addons_for_category(category: str, is_veg: bool) -> list[dict[str, Any]]:
    if category in ("Bestsellers", "Mains", "Rice & Biryani"):
        return [
            {"name": "Extra Mint Chutney & Raita", "price": 29},
            {"name": "Double Masala / Cheese", "price": 45 if is_veg else 59},
        ]
    if category in ("Starters", "Combos"):
        return [
            {"name": "Extra Dipping Sauce", "price": 25},
            {"name": "Add Chilled Beverage", "price": 55},
        ]
    if category == "Beverages":
        return [{"name": "Less Sugar / Ice", "price": 0}, {"name": "Oat Milk Upgrade", "price": 40}]
    return [{"name": "Extra Garnish Pack", "price": 25}]


def _build_dishes_for_restaurant(rest_id: ObjectId, cuisines: list[str], veg_only: bool, rng: random.Random) -> list[dict[str, Any]]:
    """Build 24-32 distinct dishes per restaurant (~800 total across 30 kitchens)."""
    pool: list[tuple] = []
    for c in cuisines:
        for item in CUISINE_DISH_POOLS.get(c, []):
            pool.append((c, *item))
    # Top up with universal complementary drinks/desserts/soups so every restaurant hits 6-10 categories cleanly
    for extra_c in ("Beverages", "Desserts & Ice Cream", "Street Food"):
        for item in CUISINE_DISH_POOLS.get(extra_c, [])[:3]:
            pool.append((cuisines[0], *item))

    if veg_only:
        pool = [p for p in pool if p[4] is True]

    target_count = rng.randint(24, 31)
    dishes: list[dict[str, Any]] = []
    used_names: set[str] = set()
    now = datetime.now(timezone.utc)

    # First pass: take canonical items from the pool
    for c_tag, base_name, cat, base_price, is_veg, spice, img, desc, allergens in pool:
        if len(dishes) >= target_count:
            break
        if base_name in used_names:
            continue
        used_names.add(base_name)
        price = int(max(49, min(899, round(base_price / 5) * 5)))
        dishes.append({
            "restaurant_id": rest_id,
            "name": base_name,
            "description": desc,
            "price": price,
            "currency": "INR",
            "category": cat,
            "cuisine": c_tag,
            "image_url": f"/assets/images/{img}",
            "is_veg": is_veg,
            "spice_level": spice,
            "is_bestseller": cat == "Bestsellers" or rng.random() < 0.22,
            "rating": round(rng.uniform(4.0, 4.9), 1),
            "addons": _pick_addons_for_category(cat, is_veg),
            "sizes": (
                [{"label": "Regular", "price_delta": 0}, {"label": "Large", "price_delta": 70}]
                if cat in ("Mains", "Rice & Biryani", "Beverages")
                else []
            ),
            "is_available": rng.random() > 0.05,
            "allergens": allergens,
            "is_seeded_catalogue": True,
            "created_at": now,
        })

    # Second pass: generate realistic template variations until target_count (24-31)
    idx = 0
    while len(dishes) < target_count and idx < len(pool) * len(VARIANTS):
        c_tag, base_name, cat, base_price, is_veg, spice, img, desc, allergens = pool[idx % len(pool)]
        v_prefix, mult, v_note = VARIANTS[(idx // len(pool)) % len(VARIANTS)]
        idx += 1
        cand_name = f"{v_prefix} {base_name}"
        if cand_name in used_names:
            continue
        used_names.add(cand_name)
        price = int(max(49, min(899, round((base_price * mult) / 5) * 5)))
        alt_cat = cat if cat != "Bestsellers" else rng.choice(["Mains", "Starters", "Combos"])
        dishes.append({
            "restaurant_id": rest_id,
            "name": cand_name,
            "description": f"{desc} {v_note}",
            "price": price,
            "currency": "INR",
            "category": alt_cat,
            "cuisine": c_tag,
            "image_url": f"/assets/images/{img}",
            "is_veg": is_veg,
            "spice_level": spice,
            "is_bestseller": False,
            "rating": round(rng.uniform(3.8, 4.8), 1),
            "addons": _pick_addons_for_category(alt_cat, is_veg),
            "sizes": [],
            "is_available": rng.random() > 0.06,
            "allergens": allergens,
            "is_seeded_catalogue": True,
            "created_at": now,
        })

    return dishes


async def seed_catalogue(db: Any) -> dict[str, Any]:
    """Safely replace only `is_seeded_catalogue` records while leaving real users & orders untouched."""
    rng = random.Random(20261215)
    now = datetime.now(timezone.utc)

    # Clear ONLY previously seeded catalogue data (never touches real users, real kitchens, or real orders)
    await db.menu_items.delete_many({"is_seeded_catalogue": True})
    await db.restaurants.delete_many({"is_seeded_catalogue": True})
    await db.offers.delete_many({"is_seeded_catalogue": True})
    await db.coupons.delete_many({"is_seeded_catalogue": True})
    await db.collections.delete_many({"is_seeded_catalogue": True})

    rest_docs: list[dict[str, Any]] = []
    dish_docs: list[dict[str, Any]] = []

    for i, bp in enumerate(RESTAURANT_BLUEPRINTS):
        (
            name, slug, primary_cuisine, cuisines, veg_only, banner_file,
            rating, rating_count, cost_for_two, eta_mins, offer_tag, is_open,
        ) = bp
        area_name, base_lat, base_lng = AREAS[i % len(AREAS)]
        # Small realistic offset strictly staying within Bengaluru graph bounds
        lat = round(base_lat + rng.uniform(-0.0025, 0.0025), 5)
        lng = round(base_lng + rng.uniform(-0.0025, 0.0025), 5)
        rest_id = ObjectId()
        eta_low = max(15, eta_mins - 4)
        eta_high = eta_mins + 5
        rest_docs.append({
            "_id": rest_id,
            "owner_id": CATALOGUE_OWNER_ID,
            "name": name,
            "slug": slug,
            "category": primary_cuisine,
            "cuisines": cuisines,
            "description": f"Fresh {primary_cuisine.lower()} & neighbourhood favourites prepared in {area_name}.",
            "rating": rating,
            "rating_count": rating_count,
            "cost_for_two": cost_for_two,
            "delivery_time_mins": eta_mins,
            "delivery_time_range": f"{eta_low}–{eta_high} mins",
            "prep_time_mins": max(12, eta_mins - 6),
            "distance_km": round(rng.uniform(0.8, 4.9), 1),
            "opening_hours": "08:00 AM – 11:30 PM",
            "offer_tag": offer_tag,
            "veg_only": veg_only,
            "is_open": is_open,
            "image_url": f"/assets/images/{banner_file}",
            "logo_url": f"/assets/images/{banner_file}",
            "address": f"{12 + i * 3}, {area_name}, Bengaluru",
            "location": {"type": "Point", "coordinates": [lng, lat]},
            "is_seeded_catalogue": True,
            "created_at": now,
        })
        dish_docs.extend(_build_dishes_for_restaurant(rest_id, cuisines, veg_only, rng))

    offer_docs = [{**o, "is_seeded_catalogue": True, "created_at": now} for o in OFFERS_DATA]
    coupon_docs = [
        {
            "code": o["code"],
            "description": o["description"],
            "type": o["type"],
            "value": float(o["value"]),
            "max_discount": float(o["max_discount"]),
            "min_order": float(o["min_order"]),
            "start_date": now - timedelta(days=1),
            "end_date": now + timedelta(days=90),
            "usage_limit": int(o["usage_limit"]),
            "per_user_limit": int(o["per_user_limit"]),
            "used_count": 0,
            "first_order_only": bool(o["first_order_only"]),
            "restaurant_id": None,
            "cuisine": o["cuisine"],
            "active": bool(o["active"]),
            "is_seeded_catalogue": True,
            "created_at": now,
        }
        for o in OFFERS_DATA
    ]
    collection_docs = [{**c, "is_seeded_catalogue": True, "created_at": now} for c in COLLECTIONS_DATA]

    if rest_docs:
        await db.restaurants.insert_many(rest_docs)
    if dish_docs:
        await db.menu_items.insert_many(dish_docs)
    if offer_docs:
        await db.offers.insert_many(offer_docs)
    if coupon_docs:
        await db.coupons.insert_many(coupon_docs)
    if collection_docs:
        await db.collections.insert_many(collection_docs)

    return {
        "restaurants": len(rest_docs),
        "dishes": len(dish_docs),
        "offers": len(offer_docs),
        "coupons": len(coupon_docs),
        "collections": len(collection_docs),
    }


async def run_cli() -> None:
    settings = get_settings()
    print(f"Connecting to '{settings.MONGODB_DB_NAME}'...")
    db = await connect_to_mongo()
    try:
        await ensure_indexes(db)
        counts = await seed_catalogue(db)
        stats = await db.command("dbStats")
        data_mb = round((stats.get("dataSize", 0) + stats.get("indexSize", 0)) / (1024 * 1024), 2)
        img_files = list((BACKEND_DIR.parent / "frontend" / "assets" / "images").glob("*.webp"))
        print("SUCCESS: TrailBite catalogue seeded!")
        print(f"  - Restaurants : {counts['restaurants']}")
        print(f"  - Dishes      : {counts['dishes']}")
        print(f"  - Offers      : {counts['offers']}")
        print(f"  - Collections : {counts['collections']}")
        print(f"  - Local WebPs : {len(img_files)}")
        print(f"  - Database size (data + indexes): {data_mb} MB (Free Atlas limit: 512 MB)")
    finally:
        await close_mongo_connection()


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed TrailBite Bengaluru catalogue safely.")
    parser.add_argument(
        "--confirm-seed",
        action="store_true",
        help="Explicitly confirm seeding 30 restaurants, ~800 dishes, offers, and collections.",
    )
    args = parser.parse_args()

    if not args.confirm_seed and os.environ.get("TRAILBITE_CONFIRM_SEED") != "1":
        print(
            "REFUSED: Explicit flag required to seed catalogue.\n"
            "Run: python -m scripts.seed_catalogue --confirm-seed   (from backend/) or\n"
            "     .\\.venv\\Scripts\\python.exe backend\\scripts\\seed_catalogue.py --confirm-seed"
        )
        sys.exit(1)

    asyncio.run(run_cli())


if __name__ == "__main__":
    main()
