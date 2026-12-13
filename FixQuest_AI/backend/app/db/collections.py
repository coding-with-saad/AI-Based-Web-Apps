"""Collection name constants (single source of truth)."""

USERS = "users"
APPLIANCES = "appliances"
DIAGNOSES = "diagnoses"
MAINTENANCE_TASKS = "maintenance_tasks"
WARRANTIES = "warranties"
TECHNICIANS = "technicians"
FEEDBACK = "feedback"
AUDIT_LOGS = "audit_logs"

ALL_COLLECTIONS: tuple[str, ...] = (
    USERS,
    APPLIANCES,
    DIAGNOSES,
    MAINTENANCE_TASKS,
    WARRANTIES,
    TECHNICIANS,
    FEEDBACK,
    AUDIT_LOGS,
)
