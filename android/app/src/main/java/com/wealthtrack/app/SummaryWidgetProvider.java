package com.wealthtrack.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.util.HashMap;
import java.util.Map;

/**
 * Home screen widget: today's / this month's spending, budget left and a Scan button.
 * The web app pushes the numbers (already formatted) through {@link WidgetPlugin}; this provider only renders them.
 */
public class SummaryWidgetProvider extends AppWidgetProvider {

    static final String PREFS = "wt_home_widget";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        for (int id : widgetIds) {
            manager.updateAppWidget(id, buildViews(context, manager, id));
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle newOptions) {
        // Resized by the user: switch between the wide (4x2) and tall (2x4) layouts.
        manager.updateAppWidget(id, buildViews(context, manager, id));
    }

    /** Re-renders every placed widget with the latest stored summary. */
    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, SummaryWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        for (int id : ids) {
            manager.updateAppWidget(id, buildViews(context, manager, id));
        }
    }

    /**
     * Wide layout for 4x2-ish sizes, compact layout for 2x2. Height is capped at two rows.
     * Android 12+ picks the right one itself as the widget is resized; older versions use the
     * size reported in the widget options.
     */
    private static RemoteViews buildViews(Context context, AppWidgetManager manager, int widgetId) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Map<SizeF, RemoteViews> layouts = new HashMap<>();
            layouts.put(new SizeF(100f, 100f), fill(context, R.layout.widget_summary_small));
            layouts.put(new SizeF(200f, 100f), fill(context, R.layout.widget_summary));
            return new RemoteViews(layouts);
        }
        Bundle options = manager.getAppWidgetOptions(widgetId);
        int minWidth = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) : 0;
        boolean small = minWidth > 0 && minWidth < 200;
        return fill(context, small ? R.layout.widget_summary_small : R.layout.widget_summary);
    }

    private static RemoteViews fill(Context context, int layoutId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);

        boolean hasData = prefs.getBoolean("hasData", false);
        boolean small = layoutId == R.layout.widget_summary_small;
        views.setTextViewText(R.id.widget_today_value, prefs.getString("today", "—"));
        if (small) {
            views.setTextViewText(
                R.id.widget_budget_short,
                hasData ? prefs.getString("budgetShort", "") : context.getString(R.string.widget_open_short)
            );
        } else {
            views.setTextViewText(R.id.widget_title, prefs.getString("title", context.getString(R.string.widget_title)));
            views.setTextViewText(R.id.widget_month_label, prefs.getString("monthLabel", context.getString(R.string.widget_month)));
            views.setTextViewText(R.id.widget_month_value, prefs.getString("month", "—"));
            views.setTextViewText(
                R.id.widget_budget_text,
                hasData ? prefs.getString("budget", "") : context.getString(R.string.widget_open_app)
            );
            views.setTextViewText(R.id.widget_updated, prefs.getString("updated", ""));
        }
        int percent = Math.max(0, Math.min(100, prefs.getInt("budgetPercent", 0)));
        boolean showProgress = hasData && prefs.getBoolean("hasBudget", false);
        views.setViewVisibility(R.id.widget_budget_progress, showProgress ? View.VISIBLE : View.GONE);
        views.setProgressBar(R.id.widget_budget_progress, 100, percent, false);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        // Tap anywhere: open the app.
        Intent open = new Intent(context, MainActivity.class);
        open.setAction(Intent.ACTION_MAIN);
        open.addCategory(Intent.CATEGORY_LAUNCHER);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, 0, open, flags));

        // Scan button: same deep link as the "Scan receipt" app shortcut.
        Intent scan = new Intent(Intent.ACTION_VIEW, Uri.parse("wealthtrack://add?mode=scan"));
        scan.setClass(context, MainActivity.class);
        scan.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(R.id.widget_scan, PendingIntent.getActivity(context, 1, scan, flags));

        return views;
    }
}
