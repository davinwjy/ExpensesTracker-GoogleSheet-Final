package com.wealthtrack.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Receives the spending summary from the web app and refreshes the home screen widget. */
@CapacitorPlugin(name = "WTWidget")
public class WidgetPlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        Context context = getContext();
        SharedPreferences.Editor editor = context
            .getSharedPreferences(SummaryWidgetProvider.PREFS, Context.MODE_PRIVATE)
            .edit();
        editor.putBoolean("hasData", call.getBoolean("hasData", true));
        editor.putString("title", call.getString("title", "WealthTrack"));
        editor.putString("today", call.getString("today", "—"));
        editor.putString("monthLabel", call.getString("monthLabel", "This month"));
        editor.putString("month", call.getString("month", "—"));
        editor.putString("budget", call.getString("budget", ""));
        editor.putString("budgetShort", call.getString("budgetShort", ""));
        editor.putBoolean("hasBudget", call.getBoolean("hasBudget", false));
        editor.putInt("budgetPercent", call.getInt("budgetPercent", 0));
        editor.putString("updated", call.getString("updated", ""));
        editor.apply();

        SummaryWidgetProvider.updateAll(context);
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void clear(PluginCall call) {
        getContext()
            .getSharedPreferences(SummaryWidgetProvider.PREFS, Context.MODE_PRIVATE)
            .edit()
            .clear()
            .apply();
        SummaryWidgetProvider.updateAll(getContext());
        call.resolve();
    }
}
