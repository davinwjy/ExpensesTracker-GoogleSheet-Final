package com.wealthtrack.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App-local plugins must be registered before the bridge starts.
        registerPlugin(ShareIntentPlugin.class);
        registerPlugin(BiometricPlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(FileSharePlugin.class);
        registerPlugin(HapticsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
