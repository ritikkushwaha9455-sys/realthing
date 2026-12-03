package sbs.realfeed.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Person;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;

import org.json.JSONObject;

import java.time.OffsetDateTime;

/** Rings like a phone call (full screen, ringtone, Answer / Decline), shows missed calls and messages. */
final class CallNotifier {
    static final String CHANNEL_CALLS = "calls_ringing_v1";
    static final String CHANNEL_MISSED = "missed_calls";
    static final String CHANNEL_MESSAGES = "messages";
    static final String TAG_CALL = "call";
    static final String TAG_MISSED = "missed";
    static final String TAG_MESSAGE = "msg";
    static final long RING_MS = 45_000;

    private CallNotifier() {}

    static void ensureChannels(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;

        NotificationChannel calls = new NotificationChannel(CHANNEL_CALLS, "Calls", NotificationManager.IMPORTANCE_HIGH);
        calls.setDescription("Incoming voice and video calls");
        Uri ringtone = RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_RINGTONE);
        if (ringtone == null) ringtone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        calls.setSound(ringtone, new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
        calls.enableVibration(true);
        calls.setVibrationPattern(new long[] {0, 1000, 800, 1000, 800});
        calls.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(calls);

        NotificationChannel missed = new NotificationChannel(CHANNEL_MISSED, "Missed calls", NotificationManager.IMPORTANCE_DEFAULT);
        missed.setDescription("Calls you didn't answer");
        manager.createNotificationChannel(missed);

        NotificationChannel messages = new NotificationChannel(CHANNEL_MESSAGES, "Messages", NotificationManager.IMPORTANCE_HIGH);
        messages.setDescription("New messages");
        manager.createNotificationChannel(messages);
    }

    private static int idFor(String key) {
        return key == null ? 0 : key.hashCode();
    }

    private static String callerName(JSONObject call) {
        JSONObject from = call.optJSONObject("from");
        String name = from == null ? "" : from.optString("name", "");
        return name.isEmpty() ? "Someone" : name;
    }

    private static boolean isVideo(JSONObject call) {
        return "video".equals(call.optString("kind"));
    }

    /** How long ago the call started (ms); large if unknown. */
    private static long ageMs(JSONObject call) {
        try {
            long started = OffsetDateTime.parse(call.optString("created_at")).toInstant().toEpochMilli();
            return Math.max(0, System.currentTimeMillis() - started);
        } catch (Exception error) {
            return 0;
        }
    }

    static Intent openSite(Context context, String url) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.putExtra(MainActivity.EXTRA_URL, url);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return intent;
    }

    static Intent answerIntent(Context context, JSONObject call) {
        Intent intent = openSite(context, Site.callUrl(call.optString("conversation_id"), call.optString("call_id"), true));
        intent.putExtra(MainActivity.EXTRA_ANSWERED_CALL, call.optString("call_id"));
        return intent;
    }

    /** A call is ringing: full-screen call screen (locked / screen off) or a call banner (phone in use). */
    static void showIncoming(Context context, JSONObject call, Bitmap photo) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        ensureChannels(context);
        String callId = call.optString("call_id");
        long age = ageMs(call);
        if (age > RING_MS + 15_000) {
            showMissed(context, call);
            return;
        }
        long ringFor = Math.max(15_000, Math.min(RING_MS, RING_MS - age));
        int id = idFor(callId);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent screen = new Intent(context, IncomingCallActivity.class);
        screen.putExtra(IncomingCallActivity.EXTRA_CALL, call.toString());
        screen.putExtra(IncomingCallActivity.EXTRA_RING_MS, ringFor);
        screen.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        PendingIntent screenIntent = PendingIntent.getActivity(context, id, screen, flags);
        PendingIntent answer = PendingIntent.getActivity(context, id + 1, answerIntent(context, call), flags);
        Intent declineIntent = new Intent(context, CallActionReceiver.class);
        declineIntent.setAction(CallActionReceiver.ACTION_DECLINE);
        declineIntent.putExtra(IncomingCallActivity.EXTRA_CALL, call.toString());
        PendingIntent decline = PendingIntent.getBroadcast(context, id + 2, declineIntent, flags);

        String name = callerName(call);
        String what = isVideo(call) ? "Incoming video call" : "Incoming voice call";
        Notification.Builder builder = new Notification.Builder(context, CHANNEL_CALLS)
                .setSmallIcon(R.drawable.ic_stat_realfeed)
                .setContentTitle(name)
                .setContentText(what + " · Realfeed")
                .setCategory(Notification.CATEGORY_CALL)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setShowWhen(false)
                .setColor(0xFF16A34A)
                .setFullScreenIntent(screenIntent, true)
                .setContentIntent(screenIntent)
                .setDeleteIntent(decline)
                .setTimeoutAfter(ringFor);
        if (photo != null) builder.setLargeIcon(photo);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Person.Builder caller = new Person.Builder().setName(name).setImportant(true);
            if (photo != null) caller.setIcon(Icon.createWithBitmap(photo));
            builder.setStyle(Notification.CallStyle.forIncomingCall(caller.build(), decline, answer).setIsVideo(isVideo(call)));
        } else {
            builder.addAction(new Notification.Action.Builder(Icon.createWithResource(context, R.drawable.ic_call_decline), "Decline", decline).build());
            builder.addAction(new Notification.Action.Builder(Icon.createWithResource(context, R.drawable.ic_call_answer), "Answer", answer).build());
        }

        Notification notification = builder.build();
        notification.flags |= Notification.FLAG_INSISTENT; // the ringtone keeps playing until answered / declined / timed out
        manager.notify(TAG_CALL, id, notification);
    }

    /** Stops the ringing for this call (answered, declined, cancelled). */
    static void cancelCall(Context context, String callId) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null && callId != null) manager.cancel(TAG_CALL, idFor(callId));
        IncomingCallActivity.closeIfShowing(callId);
    }

    static void showMissed(Context context, JSONObject call) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        ensureChannels(context);
        String callId = call.optString("call_id");
        cancelCall(context, callId);
        int id = idFor(callId);
        PendingIntent open = PendingIntent.getActivity(context, id + 3,
                openSite(context, Site.url("/messages/" + Uri.encode(call.optString("conversation_id")))),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(context, CHANNEL_MISSED)
                .setSmallIcon(R.drawable.ic_stat_realfeed)
                .setContentTitle(isVideo(call) ? "Missed video call" : "Missed voice call")
                .setContentText(callerName(call))
                .setCategory(Notification.CATEGORY_MISSED_CALL)
                .setAutoCancel(true)
                .setContentIntent(open)
                .build();
        manager.notify(TAG_MISSED, id, notification);
    }

    static void showMessage(Context context, JSONObject message) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        ensureChannels(context);
        String conversation = message.optString("conversation_id");
        int id = idFor(conversation);
        int count = 1;
        for (StatusBarNotification shown : manager.getActiveNotifications()) {
            if (TAG_MESSAGE.equals(shown.getTag()) && shown.getId() == id) {
                count = shown.getNotification().number + 1;
            }
        }
        String text = message.optString("text", "New message");
        PendingIntent open = PendingIntent.getActivity(context, id,
                openSite(context, Site.url("/messages/" + Uri.encode(conversation))),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(context, CHANNEL_MESSAGES)
                .setSmallIcon(R.drawable.ic_stat_realfeed)
                .setContentTitle(callerName(message))
                .setContentText(count > 1 ? text + "  (" + count + " new)" : text)
                .setStyle(new Notification.BigTextStyle().bigText(count > 1 ? text + "\n" + count + " new messages" : text))
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setNumber(count)
                .setAutoCancel(true)
                .setContentIntent(open)
                .build();
        manager.notify(TAG_MESSAGE, id, notification);
    }

    /** Opening the app clears the message notifications (the chats show them). */
    static void clearMessages(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        for (StatusBarNotification shown : manager.getActiveNotifications()) {
            if (TAG_MESSAGE.equals(shown.getTag())) manager.cancel(TAG_MESSAGE, shown.getId());
        }
    }
}
