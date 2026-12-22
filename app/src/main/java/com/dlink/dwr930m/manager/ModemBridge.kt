package com.dlink.dwr930m.manager

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.concurrent.Executors
import kotlin.random.Random

/**
 * Native HTTP Bridge for D-Link DWR-930M (JSONP/XML firmware variant).
 * Handles local HTTP requests natively to avoid WebView CORS/mixed-content issues.
 * Never logs passwords, tokens, IMEI, MAC, or WAN IP.
 */
class ModemBridge(
    private val context: Context,
    private val webView: WebView
) {
    private val prefs = context.getSharedPreferences("dwr930m_prefs", Context.MODE_PRIVATE)
    private val executor = Executors.newCachedThreadPool()
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile private var sessionToken: String = ""
    @Volatile private var authUsername: String = ""
    @Volatile private var authPassword: String = ""
    @Volatile private var authRealm: String = ""
    @Volatile private var authNonce: String = ""
    @Volatile private var authQop: String = "auth"
    @Volatile private var nonceCount: Int = 1

    private fun md5Hex(input: String): String {
        val bytes = MessageDigest.getInstance("MD5").digest(input.toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }

    private fun buildDigestHeader(method: String): String {
        if (authUsername.isEmpty() || authRealm.isEmpty() || authNonce.isEmpty()) {
            return ""
        }
        val uri = "/cgi/xml_action.cgi"
        val ha1 = md5Hex("$authUsername:$authRealm:$authPassword")
        val ha2 = md5Hex("$method:$uri")
        val cnonce = md5Hex("${Random.nextInt(100001)}${System.currentTimeMillis()}").substring(0, 16)
        val nc = nonceCount.toString(16).uppercase().padStart(8, '0')
        nonceCount++
        val response = md5Hex("$ha1:$authNonce:$nc:$cnonce:$authQop:$ha2")
        return "Digest username=\"$authUsername\", realm=\"$authRealm\", nonce=\"$authNonce\", " +
            "uri=\"$uri\", response=\"$response\", qop=$authQop, nc=$nc, cnonce=\"$cnonce\""
    }

    private fun parseWwwAuthenticate(header: String?) {
        if (header.isNullOrBlank()) return
        Regex("realm=\"([^\"]+)\"").find(header)?.let { authRealm = it.groupValues[1] }
        Regex("nonce=\"([^\"]+)\"").find(header)?.let { authNonce = it.groupValues[1] }
        Regex("qop=\"?([^\",\\s]+)\"?").find(header)?.let { authQop = it.groupValues[1] }
    }

    private fun sanitizeIp(raw: String): String {
        val trimmed = raw.trim().removePrefix("http://").removePrefix("https://").trimEnd('/')
        return if (Regex("^[0-9.]+(:[0-9]+)?$").matches(trimmed)) trimmed else "192.168.0.1"
    }

    private fun stripJsonp(raw: String): String {
        val s = raw.trim()
        val firstParen = s.indexOf('(')
        val lastParen = s.lastIndexOf(')')
        if (firstParen > 0 && lastParen > firstParen) {
            val prefix = s.substring(0, firstParen).trim()
            if (Regex("^[a-zA-Z0-9_$.]+$").matches(prefix)) {
                return s.substring(firstParen + 1, lastParen).trim()
            }
        }
        return s
    }

    private fun deliverCallback(callbackId: String, payload: JSONObject) {
        val encoded = JSONObject.quote(payload.toString())
        mainHandler.post {
            webView.evaluateJavascript("window.__onNativeResponse(${JSONObject.quote(callbackId)}, $encoded);", null)
        }
    }

    @JavascriptInterface
    fun getConfig(): String {
        val obj = JSONObject()
        obj.put("modemIp", prefs.getString("modem_ip", "192.168.0.1") ?: "192.168.0.1")
        obj.put("theme", prefs.getString("theme", "dark") ?: "dark")
        obj.put("savePassword", prefs.getBoolean("save_password", false))
        obj.put("savedUsername", if (prefs.getBoolean("save_password", false)) prefs.getString("saved_user", "admin") ?: "admin" else "admin")
        obj.put("savedPassword", if (prefs.getBoolean("save_password", false)) prefs.getString("saved_pass", "") ?: "" else "")
        return obj.toString()
    }

    @JavascriptInterface
    fun saveConfig(jsonStr: String) {
        try {
            val obj = JSONObject(jsonStr)
            val editor = prefs.edit()
            if (obj.has("modemIp")) editor.putString("modem_ip", sanitizeIp(obj.optString("modemIp", "192.168.0.1")))
            if (obj.has("theme")) editor.putString("theme", obj.optString("theme", "dark"))
            if (obj.has("savePassword")) {
                val save = obj.optBoolean("savePassword", false)
                editor.putBoolean("save_password", save)
                if (save) {
                    editor.putString("saved_user", obj.optString("savedUsername", "admin"))
                    editor.putString("saved_pass", obj.optString("savedPassword", ""))
                } else {
                    editor.remove("saved_user")
                    editor.remove("saved_pass")
                }
            }
            editor.apply()
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun setCredentials(username: String, password: String) {
        authUsername = username
        authPassword = password
    }

    @JavascriptInterface
    fun setSessionToken(token: String) {
        sessionToken = token
    }

    @JavascriptInterface
    fun clearSession() {
        sessionToken = ""
        authRealm = ""
        authNonce = ""
        nonceCount = 1
    }

    /**
     * Performs an asynchronous HTTP request to the modem and returns result via JS callback.
     * Supports GET/POST, automatic Cookie: token=..., Digest auth header, and JSONP unwrapping.
     */
    @JavascriptInterface
    fun request(callbackId: String, method: String, path: String, queryJson: String, timeoutMs: Int) {
        executor.execute {
            val result = JSONObject()
            var conn: HttpURLConnection? = null
            try {
                val baseIp = sanitizeIp(prefs.getString("modem_ip", "192.168.0.1") ?: "192.168.0.1")
                val queryBuilder = StringBuilder()
                if (queryJson.isNotBlank() && queryJson != "{}") {
                    val params = JSONObject(queryJson)
                    val keys = params.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val v = params.optString(k, "")
                        if (queryBuilder.isNotEmpty()) queryBuilder.append('&')
                        queryBuilder.append(URLEncoder.encode(k, "UTF-8"))
                        queryBuilder.append('=')
                        queryBuilder.append(URLEncoder.encode(v, "UTF-8"))
                    }
                }
                val cleanPath = path.trimStart('/')
                val fullUrl = buildString {
                    append("http://").append(baseIp).append('/').append(cleanPath)
                    if (queryBuilder.isNotEmpty()) {
                        append(if (cleanPath.contains('?')) '&' else '?')
                        append(queryBuilder)
                    }
                }

                conn = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = if (method.equals("POST", ignoreCase = true)) "POST" else "GET"
                    connectTimeout = timeoutMs.coerceIn(2000, 30000)
                    readTimeout = timeoutMs.coerceIn(2000, 45000)
                    useCaches = false
                    setRequestProperty("Cache-Control", "no-store, no-cache, must-revalidate")
                    setRequestProperty("Pragma", "no-cache")
                    setRequestProperty("Expires", "-1")
                    if (sessionToken.isNotBlank()) {
                        setRequestProperty("Cookie", "token=$sessionToken")
                    }
                    val digest = buildDigestHeader(requestMethod)
                    if (digest.isNotBlank()) {
                        setRequestProperty("Authorization", digest)
                    }
                }

                val code = conn.responseCode
                conn.getHeaderField("WWW-Authenticate")?.let { parseWwwAuthenticate(it) }
                conn.getHeaderField("Set-Cookie")?.let { cookie ->
                    Regex("token=([^;\\s]+)").find(cookie)?.let { sessionToken = it.groupValues[1] }
                }

                val stream = if (code in 200..399) conn.inputStream else conn.errorStream
                val rawBody = stream?.let {
                    BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { r -> r.readText() }
                } ?: ""

                result.put("ok", code in 200..299)
                result.put("status", code)
                result.put("raw", rawBody)
                result.put("body", stripJsonp(rawBody))
            } catch (e: Exception) {
                result.put("ok", false)
                result.put("status", 0)
                result.put("error", e.javaClass.simpleName + ": " + (e.message ?: "خطای ارتباط با مودم"))
            } finally {
                conn?.disconnect()
            }
            deliverCallback(callbackId, result)
        }
    }

    /**
     * Sends a raw pre-encoded query string request (useful for endpoints expecting literal JSON/encoding
     * such as postnetwork={type:...,roaming:...,isdataopen:...} or ussdparam={"ussdnumber":"*140%23"}).
     */
    @JavascriptInterface
    fun requestRaw(callbackId: String, pathAndQuery: String, timeoutMs: Int) {
        executor.execute {
            val result = JSONObject()
            var conn: HttpURLConnection? = null
            try {
                val baseIp = sanitizeIp(prefs.getString("modem_ip", "192.168.0.1") ?: "192.168.0.1")
                val fullUrl = "http://$baseIp/${pathAndQuery.trimStart('/')}"
                conn = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = timeoutMs.coerceIn(2000, 30000)
                    readTimeout = timeoutMs.coerceIn(2000, 45000)
                    useCaches = false
                    setRequestProperty("Cache-Control", "no-store, no-cache, must-revalidate")
                    setRequestProperty("Pragma", "no-cache")
                    setRequestProperty("Expires", "-1")
                    if (sessionToken.isNotBlank()) {
                        setRequestProperty("Cookie", "token=$sessionToken")
                    }
                    val digest = buildDigestHeader("GET")
                    if (digest.isNotBlank()) {
                        setRequestProperty("Authorization", digest)
                    }
                }
                val code = conn.responseCode
                conn.getHeaderField("WWW-Authenticate")?.let { parseWwwAuthenticate(it) }
                val stream = if (code in 200..399) conn.inputStream else conn.errorStream
                val rawBody = stream?.let {
                    BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { r -> r.readText() }
                } ?: ""

                result.put("ok", code in 200..299)
                result.put("status", code)
                result.put("raw", rawBody)
                result.put("body", stripJsonp(rawBody))
            } catch (e: Exception) {
                result.put("ok", false)
                result.put("status", 0)
                result.put("error", e.javaClass.simpleName + ": " + (e.message ?: "خطای ارتباط با مودم"))
            } finally {
                conn?.disconnect()
            }
            deliverCallback(callbackId, result)
        }
    }

    fun shutdown() {
        executor.shutdownNow()
    }
}
