package expo.modules.hissycalwidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import java.text.SimpleDateFormat
import java.util.Locale

// Home-screen widget: today's items (from the SharedPreferences snapshot the app
// writes on every change) + a ＋ button deep-linking into the quick-add sheet.
class HissyCalWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    ids.forEach { updateWidget(context, manager, it) }
  }

  companion object {
    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, HissyCalWidgetProvider::class.java))
      android.util.Log.d("HissyWidget", "updateAll ids=${ids.joinToString()}")
      ids.forEach { updateWidget(context, manager, it) }
      manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list)
    }

    fun updateWidget(context: Context, manager: AppWidgetManager, widgetId: Int) {
      val views = android.widget.RemoteViews(context.packageName, R.layout.hissycal_widget)

      views.setTextViewText(R.id.widget_date, headerTitle(context))

      val serviceIntent = Intent(context, HissyCalWidgetService::class.java).apply {
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
        data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
      }
      views.setRemoteAdapter(R.id.widget_list, serviceIntent)
      views.setEmptyView(R.id.widget_list, R.id.widget_empty)

      views.setOnClickPendingIntent(R.id.widget_add, openApp(context, "hissycal://add", 1, PendingIntent.FLAG_IMMUTABLE))
      views.setOnClickPendingIntent(R.id.widget_date, openApp(context, "hissycal://", 2, PendingIntent.FLAG_IMMUTABLE))
      // List rows use a template (fill-in requires a mutable PendingIntent); rows just open the app.
      views.setPendingIntentTemplate(R.id.widget_list, openApp(context, "hissycal://", 3, PendingIntent.FLAG_MUTABLE))

      manager.updateAppWidget(widgetId, views)
    }

    private fun openApp(context: Context, uri: String, requestCode: Int, mutability: Int): PendingIntent {
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      return PendingIntent.getActivity(
        context, requestCode, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or mutability,
      )
    }

    private fun headerTitle(context: Context): String {
      val snap = Snapshot.read(context) ?: return "HissyCal"
      val date = snap.optString("date", "")
      val pretty = runCatching {
        val parsed = SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(date)
        SimpleDateFormat("EEE, MMM d", Locale.US).format(parsed!!)
      }.getOrDefault(date)
      val items = snap.optJSONArray("items")
      var remaining = 0
      if (items != null) {
        for (i in 0 until items.length()) {
          val item = items.optJSONObject(i) ?: continue
          if (!item.optBoolean("done") && item.optString("type") != "note") remaining++
        }
      }
      return if (remaining > 0) "$pretty · $remaining left" else pretty
    }
  }
}
