package sbs.realfeed.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

/** "Decline" pressed on the call notification (without opening the app). */
public class CallActionReceiver extends BroadcastReceiver {
    static final String ACTION_DECLINE = "sbs.realfeed.app.DECLINE_CALL";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ACTION_DECLINE.equals(intent.getAction())) return;
        JSONObject call;
        try {
            call = new JSONObject(intent.getStringExtra(IncomingCallActivity.EXTRA_CALL));
        } catch (Exception error) {
            return;
        }
        CallNotifier.cancelCall(context, call.optString("call_id"));
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                Net.decline(call);
            } finally {
                pending.finish();
            }
        }).start();
    }
}
