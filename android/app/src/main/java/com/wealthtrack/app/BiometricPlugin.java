package com.wealthtrack.app;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Fingerprint / face unlock for the PIN lock screen (src/components/PinLockScreen.tsx).
 * The PIN stays the fallback; this only confirms the device owner.
 */
@CapacitorPlugin(name = "WTBiometric")
public class BiometricPlugin extends Plugin {

    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_WEAK;

    @PluginMethod
    public void isAvailable(PluginCall call) {
        int status = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
        JSObject result = new JSObject();
        result.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
        result.put("status", status);
        call.resolve(result);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        final String title = call.getString("title", "Buka WealthTrack");
        final String subtitle = call.getString("subtitle", "");
        final String cancelText = call.getString("cancelText", "Pakai PIN");

        getActivity().runOnUiThread(() -> {
            try {
                BiometricPrompt prompt = new BiometricPrompt(
                    getActivity(),
                    ContextCompat.getMainExecutor(getContext()),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            JSObject ret = new JSObject();
                            ret.put("success", true);
                            call.resolve(ret);
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, CharSequence errString) {
                            JSObject ret = new JSObject();
                            ret.put("success", false);
                            ret.put("code", errorCode);
                            ret.put("message", errString != null ? errString.toString() : "");
                            call.resolve(ret);
                        }
                        // onAuthenticationFailed: one unrecognized finger; the prompt stays open.
                    }
                );

                BiometricPrompt.PromptInfo.Builder info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setNegativeButtonText(cancelText)
                    .setAllowedAuthenticators(AUTHENTICATORS);
                if (subtitle != null && !subtitle.isEmpty()) {
                    info.setSubtitle(subtitle);
                }
                prompt.authenticate(info.build());
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Biometric prompt failed");
            }
        });
    }
}
