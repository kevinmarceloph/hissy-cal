package expo.modules.hissycalwidget

import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONObject

// Feeds the widget's ListView from the snapshot in SharedPreferences. Re-reads on
// every notifyAppWidgetViewDataChanged (i.e. whenever the app writes a snapshot).
class HissyCalWidgetService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Factory(applicationContext)

  class Factory(private val context: Context) : RemoteViewsFactory {
    private var items: List<JSONObject> = emptyList()

    override fun onDataSetChanged() {
      val snap = Snapshot.read(context)
      val array = snap?.optJSONArray("items")
      val next = mutableListOf<JSONObject>()
      if (array != null) {
        for (i in 0 until array.length()) {
          array.optJSONObject(i)?.let { next.add(it) }
        }
      }
      items = next.take(40)
    }

    override fun getViewAt(position: Int): RemoteViews {
      val item = items[position]
      val views = RemoteViews(context.packageName, R.layout.hissycal_widget_item)
      val done = item.optBoolean("done")
      val type = item.optString("type", "task")

      val glyph = when {
        type == "block" -> "▎"
        type == "note" -> "–"
        done -> "✓"
        else -> "○"
      }
      views.setTextViewText(R.id.item_state, glyph)
      views.setTextColor(
        R.id.item_state,
        when {
          type == "block" -> 0xFF7A9BFF.toInt()
          done -> 0xFF3FBF7F.toInt()
          else -> 0xFF6B6B76.toInt()
        },
      )

      views.setTextViewText(R.id.item_text, item.optString("text"))
      views.setTextColor(R.id.item_text, if (done) 0xFF6B6B76.toInt() else 0xFFE8E8EC.toInt())

      views.setTextViewText(R.id.item_time, timeLabel(item))

      val depth = item.optInt("depth", 0).coerceIn(0, 4)
      val indentPx = (depth * 14 * context.resources.displayMetrics.density).toInt()
      views.setViewPadding(R.id.item_row, indentPx, 0, 0, 0)

      views.setOnClickFillInIntent(R.id.item_row, Intent())
      return views
    }

    private fun timeLabel(item: JSONObject): String {
      val start = compact(item.optString("startTime", ""))
      val end = compact(item.optString("endTime", ""))
      return when {
        start.isNotEmpty() && end.isNotEmpty() -> "$start–$end"
        start.isNotEmpty() -> start
        end.isNotEmpty() -> "–$end"
        else -> ""
      }
    }

    // "15:30" → "3:30pm", "09:00" → "9am" (mirrors the shared formatTimeCompact)
    private fun compact(hhmm: String): String {
      val parts = hhmm.split(":")
      if (parts.size != 2) return ""
      val h = parts[0].toIntOrNull() ?: return ""
      val m = parts[1].toIntOrNull() ?: return ""
      val suffix = if (h % 24 < 12) "am" else "pm"
      val displayH = if (h % 12 == 0) 12 else h % 12
      return if (m == 0) "$displayH$suffix" else "$displayH:${m.toString().padStart(2, '0')}$suffix"
    }

    override fun getCount(): Int = items.size
    override fun getItemId(position: Int): Long = position.toLong()
    override fun hasStableIds(): Boolean = false
    override fun getLoadingView(): RemoteViews? = null
    override fun getViewTypeCount(): Int = 1
    override fun onCreate() {}
    override fun onDestroy() {}
  }
}
