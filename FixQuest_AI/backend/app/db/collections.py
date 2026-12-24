"""Collection name constants (single source of truth)."""

USERS = "users"
AUTH_IDENTITIES = "auth_identities"
APPLIANCES = "appliances"
DIAGNOSES = "diagnoses"
MAINTENANCE_TASKS = "maintenance_tasks"
WARRANTIES = "warranties"
TECHNICIANS = "technicians"
FEEDBACK = "feedback"
AUDIT_LOGS = "audit_logs"
CONVERSATIONS = "conversations"
NOTIFICATIONS = "notifications"
REMINDER_GENERATION_CLAIMS = "reminder_generation_claims"
UNIQUE_KEYS = "unique_keys"

ALL_COLLECTIONS: tuple[str, ...] = (
    USERS,
    AUTH_IDENTITIES,
    APPLIANCES,
    DIAGNOSES,
    MAINTENANCE_TASKS,
    WARRANTIES,
    TECHNICIANS,
    FEEDBACK,
    AUDIT_LOGS,
    CONVERSATIONS,
    NOTIFICATIONS,
    UNIQUE_KEYS,
)
