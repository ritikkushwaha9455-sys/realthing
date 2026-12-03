package sbs.realfeed.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.net.Uri;
import android.util.Log;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Tiny network helpers (run them off the main thread). */
final class Net {
    private static final String TAG = "Realfeed";

    private Net() {}

    /** "Decline" from the ringing screen / notification: tells the server, which ends the call. */
    static void decline(JSONObject call) {
        try {
            JSONObject decline = call.optJSONObject("decline");
            if (decline == null) return;
            Uri target = Uri.parse(decline.optString("url"));
            String host = target.getHost() == null ? "" : target.getHost().toLowerCase();
            if (!"https".equals(target.getScheme()) || !host.endsWith(".supabase.co")) return;
            JSONObject body = new JSONObject();
            body.put("action", "decline");
            body.put("call_id", call.optString("call_id"));
            body.put("callee_id", call.optString("callee_id"));
            body.put("token", decline.optString("token"));
            HttpURLConnection connection = (HttpURLConnection) new URL(target.toString()).openConnection();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            Log.i(TAG, "decline → " + connection.getResponseCode());
            connection.disconnect();
        } catch (Exception error) {
            Log.w(TAG, "decline failed", error);
        }
    }

    /** The caller's photo as a round bitmap (null if there isn't one or it doesn't load quickly). */
    static Bitmap roundPhoto(String address, int size) {
        if (address == null || !address.startsWith("https://")) return null;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(address).openConnection();
            connection.setConnectTimeout(3000);
            connection.setReadTimeout(3000);
            Bitmap raw;
            try (InputStream in = connection.getInputStream()) {
                raw = BitmapFactory.decodeStream(in);
            }
            if (raw == null) return null;
            Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(out);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint);
            paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
            int side = Math.min(raw.getWidth(), raw.getHeight());
            Rect from = new Rect((raw.getWidth() - side) / 2, (raw.getHeight() - side) / 2, (raw.getWidth() + side) / 2, (raw.getHeight() + side) / 2);
            canvas.drawBitmap(raw, from, new Rect(0, 0, size, size), paint);
            return out;
        } catch (Exception error) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
