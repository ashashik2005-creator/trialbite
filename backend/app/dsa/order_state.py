"""
Directed State Machine Graph for valid order status transitions & role rules.

WHY A STATE MACHINE GRAPH?
Without a formal directed graph, bugs could allow illegal jumps like
"Delivered -> Placed", cancelling food after the chef already started cooking,
or letting a restaurant mark an order "Delivered". Representing states as graph nodes
and transitions as role-labeled directed edges enforces business rules in O(1) time.

ORDER FLOW GRAPH:
  Placed ──(restaurant)──▶ Accepted ──(restaurant)──▶ Preparing
    │                         │                           │
    └──(customer/rest)──▶ Cancelled ◀──(customer/rest)    │ (delivery)
                                                          ▼
                       Delivered ◀──(delivery)── Out for Delivery ◀──(delivery)── Picked Up

COMPLEXITY
- can_transition / can_cancel / next_allowed_statuses: O(1) time and O(1) space
  (fixed 7-state graph).
"""

from dataclasses import dataclass


VALID_STATUSES = (
    "Placed",
    "Accepted",
    "Preparing",
    "Picked Up",
    "Out for Delivery",
    "Delivered",
    "Cancelled",
)

ACTIVE_STATUSES = frozenset({
    "Placed",
    "Accepted",
    "Preparing",
    "Picked Up",
    "Out for Delivery",
})

TERMINAL_STATUSES = frozenset({"Delivered", "Cancelled"})

# Cancellation is strictly allowed ONLY before Preparing starts.
CANCELLABLE_STATUSES = frozenset({"Placed", "Accepted"})


@dataclass(frozen=True)
class TransitionRule:
    """Directed edge in the order state graph."""

    target_status: str
    allowed_roles: frozenset[str]


# Directed adjacency list: current_status -> list of allowed outgoing edges
STATE_GRAPH: dict[str, list[TransitionRule]] = {
    "Placed": [
        TransitionRule("Accepted", frozenset({"restaurant", "admin"})),
        TransitionRule("Cancelled", frozenset({"customer", "restaurant", "admin"})),
    ],
    "Accepted": [
        TransitionRule("Preparing", frozenset({"restaurant", "admin"})),
        TransitionRule("Cancelled", frozenset({"customer", "restaurant", "admin"})),
    ],
    "Preparing": [
        TransitionRule("Picked Up", frozenset({"delivery", "admin"})),
    ],
    "Picked Up": [
        TransitionRule("Out for Delivery", frozenset({"delivery", "admin"})),
    ],
    "Out for Delivery": [
        TransitionRule("Delivered", frozenset({"delivery", "admin"})),
    ],
    "Delivered": [],
    "Cancelled": [],
}


class InvalidTransitionError(ValueError):
    """Raised when an order status change violates the state machine or role rules."""


class OrderStateMachine:
    """Validates order transitions, cancellation windows, and admin overrides."""

    @staticmethod
    def can_cancel(current_status: str) -> bool:
        """Cancellation is allowed ONLY before Preparing ('Placed' or 'Accepted')."""
        return current_status in CANCELLABLE_STATUSES

    @staticmethod
    def next_allowed_statuses(current_status: str, role: str) -> list[str]:
        """Return valid next statuses that `role` is permitted to trigger right now."""
        clean_role = role.strip().lower()
        edges = STATE_GRAPH.get(current_status, [])
        return [edge.target_status for edge in edges if clean_role in edge.allowed_roles]

    @staticmethod
    def validate_transition(current_status: str, target_status: str, role: str) -> None:
        """
        Verify that moving from `current_status` to `target_status` is legal for `role`.
        Raises InvalidTransitionError with a clear message if not allowed.
        """
        if current_status not in STATE_GRAPH:
            raise InvalidTransitionError(f"Unknown current status: '{current_status}'")
        if target_status not in STATE_GRAPH:
            raise InvalidTransitionError(f"Unknown target status: '{target_status}'")

        clean_role = role.strip().lower()
        if target_status == "Cancelled" and current_status not in CANCELLABLE_STATUSES:
            raise InvalidTransitionError(
                f"Cannot cancel an order once it is '{current_status}'. "
                "Cancellation is allowed only before Preparing."
            )

        edges = STATE_GRAPH[current_status]
        matching_edge = next((e for e in edges if e.target_status == target_status), None)
        if matching_edge is None:
            raise InvalidTransitionError(
                f"Invalid order transition: '{current_status}' -> '{target_status}'."
            )
        if clean_role not in matching_edge.allowed_roles:
            allowed = ", ".join(sorted(matching_edge.allowed_roles))
            raise InvalidTransitionError(
                f"Role '{clean_role}' cannot move order from '{current_status}' to '{target_status}'. "
                f"Allowed roles: {allowed}."
            )

    @staticmethod
    def validate_admin_override(current_status: str, target_status: str, role: str, reason: str) -> None:
        """
        Admin emergency override: requires role == 'admin', a valid target status,
        a different status than current, and a non-empty audit reason.
        """
        if role.strip().lower() != "admin":
            raise InvalidTransitionError("Only an admin can perform a manual status override.")
        if target_status not in STATE_GRAPH:
            raise InvalidTransitionError(f"Unknown target status: '{target_status}'")
        if current_status == target_status:
            raise InvalidTransitionError(f"Order is already in '{target_status}' status.")
        if not reason or not reason.strip():
            raise InvalidTransitionError("Admin override requires a non-empty reason for the audit log.")
