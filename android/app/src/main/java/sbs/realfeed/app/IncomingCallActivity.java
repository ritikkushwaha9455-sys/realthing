package sbs.realfeed.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.lang.ref.WeakReference;

/** The full-screen "someone is calling you" screen, shown even over the lock screen. */
public class IncomingCallActivity extends Activity {
    static final String EXTRA_CALL = "call";
    static final String EXTRA_RING_MS = "ring_ms";

    private static WeakReference<IncomingCallActivity> showing = new WeakReference<>(null);
    private final Handler handler = new Handler(Looper.getMainLooper());
    private JSONObject call;
    private ImageView photoView;
    private boolean done;

    /** The call was answered elsewhere, cancelled or missed: close this screen. */
    static void closeIfShowing(String callId) {
        IncomingCallActivity activity = showing.get();
        if (activity == null || callId == null) return;
        activity.runOnUiThread(() -> {
            if (activity.call != null && callId.equals(activity.call.optString("call_id"))) activity.finishCall();
        });
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        if (!load(getIntent())) {
            finish();
            return;
        }
        showing = new WeakReference<>(this);
        setContentView(buildScreen());
        long ringFor = getIntent().getLongExtra(EXTRA_RING_MS, CallNotifier.RING_MS);
        handler.postDelayed(this::finishCall, ringFor);
        loadPhoto();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (load(intent)) {
            setIntent(intent);
            setContentView(buildScreen());
            loadPhoto();
        }
    }

    private boolean load(Intent intent) {
        try {
            call = new JSONObject(intent.getStringExtra(EXTRA_CALL));
            return !call.optString("call_id").isEmpty();
        } catch (Exception error) {
            return false;
        }
    }

    private int dp(float value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    private TextView text(String value, float sp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private LinearLayout roundButton(int icon, int color, String label, View.OnClickListener onClick) {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        ImageButton button = new ImageButton(this);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(color);
        button.setBackground(circle);
        button.setImageResource(icon);
        button.setContentDescription(label);
        button.setOnClickListener(onClick);
        column.addView(button, new LinearLayout.LayoutParams(dp(72), dp(72)));
        TextView caption = text(label, 14, Color.WHITE, false);
        caption.setPadding(0, dp(8), 0, 0);
        column.addView(caption);
        return column;
    }

    private View buildScreen() {
        JSONObject from = call.optJSONObject("from");
        String name = from == null ? "" : from.optString("name", "");
        if (name.isEmpty()) name = "Someone";
        String handle = from == null ? "" : from.optString("handle", "");
        boolean video = "video".equals(call.optString("kind"));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0B0F14);

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.VERTICAL);
        top.setGravity(Gravity.CENTER_HORIZONTAL);
        top.setPadding(dp(24), dp(72), dp(24), 0);
        top.addView(text("Realfeed · " + (video ? "Incoming video call" : "Incoming voice call"), 15, 0xCCFFFFFF, false));

        photoView = new ImageView(this);
        GradientDrawable avatar = new GradientDrawable();
        avatar.setShape(GradientDrawable.OVAL);
        avatar.setColor(0xFF1F2937);
        photoView.setBackground(avatar);
        LinearLayout.LayoutParams photoSize = new LinearLayout.LayoutParams(dp(128), dp(128));
        photoSize.topMargin = dp(40);
        top.addView(photoView, photoSize);

        TextView initials = text(initialsOf(name), 44, Color.WHITE, true);
        initials.setTag("initials");
        LinearLayout.LayoutParams initialsSize = new LinearLayout.LayoutParams(dp(128), dp(128));
        initialsSize.topMargin = -dp(128);
        top.addView(initials, initialsSize);

        TextView nameView = text(name, 30, Color.WHITE, true);
        nameView.setPadding(0, dp(24), 0, 0);
        top.addView(nameView);
        if (!handle.isEmpty()) top.addView(text("@" + handle, 16, 0xB3FFFFFF, false));
        root.addView(top, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP));

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setGravity(Gravity.CENTER);
        buttons.setPadding(dp(32), 0, dp(32), dp(72));
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        buttons.addView(roundButton(R.drawable.ic_call_decline, 0xFFE5484D, "Decline", v -> decline()), half);
        buttons.addView(roundButton(video ? R.drawable.ic_call_video : R.drawable.ic_call_answer, 0xFF16A34A, "Answer", v -> answer()), half);
        root.addView(buttons, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        return root;
    }

    private static String initialsOf(String name) {
        StringBuilder out = new StringBuilder();
        for (String part : name.trim().split("\\s+")) {
            if (!part.isEmpty() && out.length() < 2) out.appendCodePoint(Character.toUpperCase(part.codePointAt(0)));
        }
        return out.length() == 0 ? "?" : out.toString();
    }

    private void loadPhoto() {
        JSONObject from = call.optJSONObject("from");
        String address = from == null ? null : from.optString("avatar", null);
        if (address == null || !address.startsWith("https://")) return;
        new Thread(() -> {
            Bitmap photo = Net.roundPhoto(address, dp(128));
            if (photo == null) return;
            runOnUiThread(() -> {
                if (isFinishing() || photoView == null) return;
                photoView.setImageBitmap(photo);
                View initials = getWindow().getDecorView().findViewWithTag("initials");
                if (initials != null) initials.setVisibility(View.GONE);
            });
        }).start();
    }

    private void answer() {
        if (done) return;
        done = true;
        String callId = call.optString("call_id");
        CallNotifier.cancelCall(this, callId);
        Intent open = CallNotifier.answerIntent(this, call);
        KeyguardManager keyguard = getSystemService(KeyguardManager.class);
        if (keyguard != null && keyguard.isKeyguardLocked()) {
            // Unlock first (PIN / fingerprint), then the call opens in Realfeed.
            keyguard.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    startActivity(open);
                    finish();
                }

                @Override
                public void onDismissCancelled() {
                    startActivity(open);
                    finish();
                }

                @Override
                public void onDismissError() {
                    startActivity(open);
                    finish();
                }
            });
        } else {
            startActivity(open);
            finish();
        }
    }

    private void decline() {
        if (done) return;
        done = true;
        JSONObject declined = call;
        CallNotifier.cancelCall(this, declined.optString("call_id"));
        new Thread(() -> Net.decline(declined)).start();
        finish();
    }

    private void finishCall() {
        done = true;
        if (!isFinishing()) finish();
    }

    @Override
    public void onBackPressed() {
        // Back doesn't hang up a ringing call: it just hides this screen (the call keeps ringing in the bar).
        finish();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (showing.get() == this) showing = new WeakReference<>(null);
        super.onDestroy();
    }
}
