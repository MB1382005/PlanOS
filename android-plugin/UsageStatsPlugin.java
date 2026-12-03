package com.planos.tracker;

import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Process;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Calendar;
import java.util.List;

@CapacitorPlugin(name = "UsageStats")
public class UsageStatsPlugin extends Plugin {

    @PluginMethod
    public void hasUsagePermission(PluginCall call) {
        AppOpsManager appOps = (AppOpsManager) getContext().getSystemService(Context.APP_OPS_SERVICE);
        int mode = appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                getContext().getPackageName()
        );
        JSObject ret = new JSObject();
        ret.put("granted", mode == AppOpsManager.MODE_ALLOWED);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestUsagePermission(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void getTodayUsage(PluginCall call) {
        UsageStatsManager usm = (UsageStatsManager) getContext().getSystemService(Context.USAGE_STATS_SERVICE);
        PackageManager pm = getContext().getPackageManager();

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        long startTime = cal.getTimeInMillis();
        long endTime = System.currentTimeMillis();

        List<UsageStats> stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, startTime, endTime);
        JSArray apps = new JSArray();
        String latestApp = "";
        long latestTime = 0;

        if (stats != null) {
            for (UsageStats u : stats) {
                long fg = u.getTotalTimeInForeground();
                if (fg <= 0) continue;

                String label = u.getPackageName();
                try {
                    ApplicationInfo ai = pm.getApplicationInfo(u.getPackageName(), 0);
                    label = pm.getApplicationLabel(ai).toString();
                } catch (Exception ignored) {}

                if (u.getLastTimeUsed() > latestTime) {
                    latestTime = u.getLastTimeUsed();
                    latestApp = label;
                }

                JSObject item = new JSObject();
                item.put("packageName", u.getPackageName());
                item.put("appName", label);
                item.put("totalTimeInForegroundMs", fg);
                apps.put(item);
            }
        }

        JSObject ret = new JSObject();
        ret.put("apps", apps);
        ret.put("currentApp", latestApp);
        call.resolve(ret);
    }
}
