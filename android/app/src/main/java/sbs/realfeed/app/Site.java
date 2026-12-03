package sbs.realfeed.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

/** The website the app shows, and the few things the app remembers. */
final class Site {
    static final String ORIGIN = "https://realfeed.sbs";
    static final String HOST = "realfeed.sbs";
    static final String AUTH_SCHEME = "sbs.realfeed.app";
    static final String AUTH_HOST = "auth-callback";

    private Site() {}

    /** True for https://realfeed.sbs/... (and its subdomains). */
    static boolean isOwn(Uri uri) {
        if (uri == null || !"https".equals(uri.getScheme()) || uri.getHost() == null) return false;
        String host = uri.getHost().toLowerCase();
        return host.equals(HOST) || host.endsWith("." + HOST);
    }

    /** A path like "/messages/abc" becomes a full address on the site; anything else → home. */
    static String url(String path) {
        if (path == null || !path.startsWith("/") || path.startsWith("//")) return ORIGIN + "/";
        return ORIGIN + path;
    }

    static String callUrl(String conversationId, String callId, boolean answer) {
        return url("/messages/" + Uri.encode(conversationId) + "?call=" + Uri.encode(callId) + (answer ? "&answer=1" : ""));
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("realfeed", Context.MODE_PRIVATE);
    }

    static String pushToken(Context context) {
        return prefs(context).getString("push_token", "");
    }

    static void setPushToken(Context context, String token) {
        prefs(context).edit().putString("push_token", token == null ? "" : token).apply();
    }

    static String authNext(Context context) {
        return prefs(context).getString("auth_next", "/");
    }

    static void setAuthNext(Context context, String next) {
        prefs(context).edit().putString("auth_next", next).apply();
    }

    static boolean askedNotifications(Context context) {
        return prefs(context).getBoolean("asked_notifications", false);
    }

    static void setAskedNotifications(Context context) {
        prefs(context).edit().putBoolean("asked_notifications", true).apply();
    }
}
