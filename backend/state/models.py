from django.db import models


class CalendarState(models.Model):
    """One row holding the whole AppState JSON blob (state-document, not normalized).

    Single user for now: a constant `key="default"` singleton row. The `key` column is
    kept so multi-user later derives it from the token's owner — no future migration.
    """

    key = models.CharField(max_length=64, unique=True, default="default")
    data = models.JSONField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"CalendarState(key={self.key!r}, updated_at={self.updated_at})"
