package expo.modules.insightsms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.UUID

private object BankQueue {
  private val alert = Regex("\\b(paiement|achat|purchase|payment|paid|refund|credited|remboursement|debited|débité|retrait)\\b", RegexOption.IGNORE_CASE)
  private val code = Regex("\\b(otp|verification|vérification|passcode|pin|code de|security code|one.time)\\b", RegexOption.IGNORE_CASE)
  private fun prefs(context: Context) = context.getSharedPreferences("insight_bank_sms", Context.MODE_PRIVATE)
  private fun list(value: String?) = runCatching { JSONArray(value ?: "[]") }.getOrDefault(JSONArray())
  private fun sender(value: String) = value.trim().uppercase(Locale.ROOT)

  @Synchronized
  fun configure(context: Context, uid: String, senders: List<String>) {
    val p = prefs(context)
    val valid = senders.map(::sender).distinct().filter { it.matches(Regex("[+A-Z0-9._ -]{1,32}")) }.take(12)
    if (valid.isEmpty()) {
      if (p.getString("owner", null) == uid) p.edit().clear().apply()
      return
    }
    val editor = p.edit().putString("owner", uid).putString("senders", JSONArray(valid).toString())
    if (p.getString("owner", null) != uid) editor.remove("queue")
    editor.apply()
  }

  @Synchronized
  fun settings(context: Context, uid: String): List<String> {
    val p = prefs(context)
    if (p.getString("owner", null) != uid) return emptyList()
    val values = list(p.getString("senders", null))
    return (0 until values.length()).map { values.getString(it) }
  }

  @Synchronized
  fun receive(context: Context, from: String, body: String) {
    val p = prefs(context)
    val owner = p.getString("owner", null) ?: return
    if (sender(from) !in settings(context, owner) || !alert.containsMatchIn(body) || code.containsMatchIn(body)) return
    val queue = list(p.getString("queue", null))
    val next = JSONArray()
    // Preserve the most recent bank alerts if the app hasn't been opened in a while.
    for (i in maxOf(0, queue.length() - 24) until queue.length()) next.put(queue.getJSONObject(i))
    next.put(JSONObject().put("id", UUID.randomUUID().toString()).put("text", body.take(2000)))
    p.edit().putString("queue", next.toString()).apply()
  }

  @Synchronized
  fun pending(context: Context, uid: String): List<Map<String, String>> {
    val p = prefs(context)
    if (p.getString("owner", null) != uid) return emptyList()
    val queue = list(p.getString("queue", null))
    return (0 until queue.length()).map {
      val item = queue.getJSONObject(it)
      mapOf("id" to item.getString("id"), "text" to item.getString("text"))
    }
  }

  @Synchronized
  fun acknowledge(context: Context, uid: String, id: String) {
    val p = prefs(context)
    if (p.getString("owner", null) != uid) return
    val queue = list(p.getString("queue", null))
    val next = JSONArray()
    for (i in 0 until queue.length()) {
      val item = queue.getJSONObject(i)
      if (item.getString("id") != id) next.put(item)
    }
    p.edit().putString("queue", next.toString()).apply()
  }
}

class BankSmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent)
    val from = parts.firstOrNull()?.originatingAddress ?: return
    BankQueue.receive(context, from, parts.joinToString("") { it.messageBody.orEmpty() })
  }
}

class InsightSmsModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("InsightSms")
    AsyncFunction("settings") { uid: String -> BankQueue.settings(context, uid) }
    AsyncFunction("configure") { uid: String, senders: List<String> -> BankQueue.configure(context, uid, senders) }
    AsyncFunction("pending") { uid: String -> BankQueue.pending(context, uid) }
    AsyncFunction("acknowledge") { uid: String, id: String -> BankQueue.acknowledge(context, uid, id) }
  }
}
