package expo.modules.hissycalwidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// The M2 snapshot bridge: the RN app hands over the compact today-document as JSON;
// it lands in SharedPreferences (the widget's offline data source) and every placed
// widget re-renders. requestPinWidget lets the app offer "add widget" in Settings.
class HissycalWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HissycalWidget")

    Function("writeWidgetSnapshot") { json: String ->
      val context = appContext.reactContext ?: return@Function
      android.util.Log.d("HissyWidget", "writeWidgetSnapshot ${json.length}b")
      Snapshot.write(context, json)
      HissyCalWidgetProvider.updateAll(context)
    }

    // {apiUrl, token} — parity with iOS; a future refresh worker will use it.
    Function("writeWidgetConfig") { json: String ->
      val context = appContext.reactContext ?: return@Function
      context.getSharedPreferences("hissycal_widget", Context.MODE_PRIVATE)
        .edit().putString("config", json).commit()
    }

    Function("requestPinWidget") {
      val context = appContext.reactContext ?: return@Function false
      val manager = AppWidgetManager.getInstance(context)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.isRequestPinAppWidgetSupported) {
        manager.requestPinAppWidget(
          ComponentName(context, HissyCalWidgetProvider::class.java), null, null,
        )
      } else {
        false
      }
    }
  }
}

object Snapshot {
  private const val PREFS = "hissycal_widget"
  private const val KEY = "snapshot"

  fun write(context: Context, json: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putString(KEY, json).commit()
  }

  fun read(context: Context): org.json.JSONObject? {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .getString(KEY, null) ?: return null
    return runCatching { org.json.JSONObject(raw) }.getOrNull()
  }
}
