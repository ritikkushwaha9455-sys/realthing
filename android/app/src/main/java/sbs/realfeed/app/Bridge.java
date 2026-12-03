package sbs.realfeed.app;

import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import java.lang.ref.WeakReference;

/**
 * window.RealfeedAndroid inside the page: lets the website register this phone for calls and
 * open the few phone settings it needs. Nothing secret goes through here.
 */
public final class Bridge {
    private final WeakReference<MainActivity> activity;

    Bridge(MainActivity activity) {
        this.activity = new WeakReference<>(activity);
    }

    @JavascriptInterface
    public String version() {
        return "1";
    }

    /** This phone's push token (empty until Firebase has given one). */
    @JavascriptInterface
    public String pushToken() {
        MainActivity a = activity.get();
        return a == null ? "" : Site.pushToken(a);
    }

    @JavascriptInterface
    public boolean notificationsAllowed() {
        MainActivity a = activity.get();
        if (a == null) return false;
        NotificationManager manager = a.getSystemService(NotificationManager.class);
        return manager != null && manager.areNotificationsEnabled();
    }

    /** Android 14+ asks separately for "full-screen" call screens. */
    @JavascriptInterface
    public boolean fullScreenAllowed() {
        MainActivity a = activity.get();
        if (a == null) return false;
        if (Build.VERSION.SDK_INT < 34) return true;
        NotificationManager manager = a.getSystemService(NotificationManager.class);
        return manager != null && manager.canUseFullScreenIntent();
    }

    @JavascriptInterface
    public void requestNotifications() {
        MainActivity a = activity.get();
        if (a != null) a.runOnUiThread(a::requestNotificationsAgain);
    }

    @JavascriptInterface
    public void openFullScreenSettings() {
        MainActivity a = activity.get();
        if (a == null || Build.VERSION.SDK_INT < 34) return;
        a.runOnUiThread(() -> {
            try {
                a.startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + a.getPackageName())));
            } catch (Exception error) {
                a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName())));
            }
        });
    }

    @JavascriptInterface
    public void openAppSettings() {
        MainActivity a = activity.get();
        if (a == null) return;
        a.runOnUiThread(() -> a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()))));
    }

    /** "Continue with Google": Google doesn't allow sign-in inside apps' web views, so it opens in the browser. */
    @JavascriptInterface
    public void signInExternally(String url, String next) {
        MainActivity a = activity.get();
        if (a == null || url == null || !url.startsWith("https://")) return;
        Site.setAuthNext(a, next != null && next.startsWith("/") && !next.startsWith("//") ? next : "/");
        a.runOnUiThread(() -> a.openOutside(Uri.parse(url)));
    }

    /** The page answered / ended a call: stop any ringing for it. */
    @JavascriptInterface
    public void clearCall(String callId) {
        MainActivity a = activity.get();
        if (a != null && callId != null) CallNotifier.cancelCall(a, callId);
    }
}
