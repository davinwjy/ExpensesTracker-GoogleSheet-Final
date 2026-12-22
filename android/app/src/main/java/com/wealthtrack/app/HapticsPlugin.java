package com.wealthtrack.app;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.HapticFeedbackConstants;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Short haptic feedback for the web app (the Android WebView ignores navigator.vibrate).
 * "tap" is a light key click, "error" a double buzz for a wrong PIN.
 */
@CapacitorPlugin(name = "WTHaptics")
public class HapticsPlugin extends Plugin {

    @PluginMethod
    public void tap(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            View view = getBridge().getWebView();
            boolean done = view != null && view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            if (!done) vibrate(new long[] { 0, 12 });
        });
        call.resolve();
    }

    @PluginMethod
    public void error(PluginCall call) {
        vibrate(new long[] { 0, 40, 60, 40 });
        call.resolve();
    }

    private void vibrate(long[] pattern) {
        try {
            Vibrator vibrator = (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator == null || !vibrator.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1));
            } else {
                vibrator.vibrate(pattern, -1);
            }
        } catch (Exception ignored) {
            // Haptics are a nicety; never fail the call.
        }
    }
}
