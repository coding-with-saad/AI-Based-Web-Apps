"""In-app notification request/response schemas.

Notifications are owner-scoped records generated from eligible maintenance
tasks and warranties. They are strictly in-app: no email, SMS, or push channel
is implemented or claimed.
"""

from enum import Enum

from pydantic import BaseModel

from app.schemas.common import UTCDateTime


class NotificationType(str, Enum):
    MAINTENANCE_DUE = "maintenance_due"
    OVERDUE_MAINTENANCE = "overdue_maintenance"
    WARRANTY_EXPIRY = "warranty_expiry"


class NotificationSourceType(str, Enum):
    MAINTENANCE_TASK = "maintenance_task"
    WARRANTY = "warranty"


class NotificationResponse(BaseModel):
    id: str
    type: NotificationType
    title: str
    message: str
    source_type: NotificationSourceType
    source_id: str
    dedup_key: str
    is_read: bool
    read_at: UTCDateTime | None = None
    created_at: UTCDateTime
    updated_at: UTCDateTime


class UnreadCountResponse(BaseModel):
    unread_count: int


class MarkAllReadResponse(BaseModel):
    updated: int
    unread_count: int = 0


class GenerateRemindersResponse(BaseModel):
    created: int
    unread_count: int
