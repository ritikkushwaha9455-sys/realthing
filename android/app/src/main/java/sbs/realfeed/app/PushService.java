package sbs.realfeed.app;

import android.graphics.Bitmap;
import android.util.Log;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONObject;

/** Receives Realfeed's push messages (Firebase Cloud Messaging) even when the app is closed. */
public class PushService extends FirebaseMessagingService {

    @Override
    public void onNewToken(String token) {
        Site.setPushToken(this, token);
        MainActivity.pushTokenChanged();
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        String json = message.getData().get("json");
        if (json == null) return;
        JSONObject data;
        try {
            data = new JSONObject(json);
        } catch (Exception error) {
            Log.w("Realfeed", "bad push", error);
            return;
        }
        String type = data.optString("type");
        boolean appOnScreen = MainActivity.isOnScreen();
        switch (type) {
            case "call":
                if (appOnScreen) return; // Realfeed is open: it rings by itself
                JSONObject from = data.optJSONObject("from");
                float density = getResources().getDisplayMetrics().density;
                Bitmap photo = Net.roundPhoto(from == null ? null : from.optString("avatar", null), Math.round(96 * density));
                CallNotifier.showIncoming(this, data, photo);
                break;
            case "missed_call":
                if (appOnScreen) {
                    CallNotifier.cancelCall(this, data.optString("call_id"));
                    return;
                }
                CallNotifier.showMissed(this, data);
                break;
            case "message":
                if (appOnScreen) return; // the chat shows it
                CallNotifier.showMessage(this, data);
                break;
            default:
                break;
        }
    }
}
