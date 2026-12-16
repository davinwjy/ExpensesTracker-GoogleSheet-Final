package com.wealthtrack.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * Receives images shared to the app ("Share" -> WealthTrack) and hands them to the web app,
 * which opens the Add Expense scanner (src/hooks/useLaunchActions.ts).
 */
@CapacitorPlugin(name = "WTShareIntent")
public class ShareIntentPlugin extends Plugin {

    private static final int MAX_BYTES = 25 * 1024 * 1024;
    private JSObject pending;

    @Override
    public void load() {
        if (getActivity() != null) {
            JSObject data = readSharedImage(getActivity().getIntent());
            if (data != null) {
                pending = data;
                // Do not handle the same share again after a configuration change.
                getActivity().setIntent(new Intent(Intent.ACTION_MAIN));
            }
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        JSObject data = readSharedImage(intent);
        if (data != null) {
            // Kept until the web app confirms it scanned it, in case the page reloads first.
            pending = data;
            notifyListeners("shareReceived", data);
        }
    }

    /**
     * Returns the last shared image. It stays available until clearPending() is called,
     * so a page reload right after a cold start (service worker update, login) does not lose it.
     */
    @PluginMethod
    public void takePending(PluginCall call) {
        call.resolve(pending != null ? pending : new JSObject());
    }

    /** Called by the web app once the shared image reached the scanner. */
    @PluginMethod
    public void clearPending(PluginCall call) {
        pending = null;
        call.resolve();
    }

    private JSObject readSharedImage(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return null;
        String type = intent.getType();
        if (type == null || !type.startsWith("image/")) return null;

        Uri uri;
        if (Build.VERSION.SDK_INT >= 33) {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        } else {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }
        if (uri == null) return null;

        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[64 * 1024];
            int total = 0;
            int read;
            while ((read = in.read(buffer)) != -1) {
                total += read;
                if (total > MAX_BYTES) {
                    Logger.warn("WTShareIntent", "Shared image too large, ignored");
                    return null;
                }
                out.write(buffer, 0, read);
            }
            String mime = getContext().getContentResolver().getType(uri);
            JSObject data = new JSObject();
            data.put("base64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            data.put("mimeType", mime != null ? mime : type);
            return data;
        } catch (Exception e) {
            Logger.error("WTShareIntent", "Could not read shared image", e);
            return null;
        }
    }
}
