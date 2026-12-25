package com.servicepro.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Runs while a technician is on duty: sends the phone's position to the ServicePro server every few seconds
 * (also with the screen off) and shows new job alerts as phone notifications.
 */
public class TrackerService extends Service implements LocationListener {
    public static volatile boolean running = false;
    private static final String CH_TRACK = "sp_track", CH_ALERT = "sp_alert";
    private LocationManager lm;
    private HandlerThread thread;
    private Handler bg;
    private long lastSent = 0;
    private Location lastLoc = null;
    private int alertId = 5000;
    private final Runnable alertPoll = new Runnable() {
        @Override public void run() {
            if (!running) return;
            try { pollAlerts(); } catch (Exception ignored) {}
            bg.postDelayed(this, 15000);
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CH_TRACK, "On duty", NotificationManager.IMPORTANCE_LOW));
            NotificationChannel a = new NotificationChannel(CH_ALERT, "Job alerts", NotificationManager.IMPORTANCE_HIGH);
            nm.createNotificationChannel(a);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new NotificationCompat.Builder(this, CH_TRACK)
                .setContentTitle("ServicePro")
                .setContentText("On duty. Your location is shared with the office.")
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setOngoing(true).setContentIntent(pi).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(4711, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        else startForeground(4711, n);

        SharedPreferences p = getSharedPreferences("sp", MODE_PRIVATE);
        if (!p.getBoolean("on", false) || p.getString("token", "").isEmpty()) { stopSelf(); return START_NOT_STICKY; }
        if (!running) {
            running = true;
            thread = new HandlerThread("sp-track");
            thread.start();
            bg = new Handler(thread.getLooper());
            lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            try {
                if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER))
                    lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 10000, 15, this, thread.getLooper());
                if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER))
                    lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 20000, 30, this, thread.getLooper());
            } catch (SecurityException e) { stopSelf(); return START_NOT_STICKY; }
            bg.postDelayed(alertPoll, 3000);
        }
        return START_STICKY;
    }

    @Override public void onLocationChanged(Location l) {
        long now = System.currentTimeMillis();
        boolean moved = lastLoc == null || l.distanceTo(lastLoc) > 25;
        if (now - lastSent < 15000 || (!moved && now - lastSent < 60000)) return;
        lastSent = now; lastLoc = l;
        try {
            SharedPreferences p = getSharedPreferences("sp", MODE_PRIVATE);
            JSONObject b = new JSONObject();
            b.put("lat", l.getLatitude()); b.put("lng", l.getLongitude()); b.put("acc", l.getAccuracy());
            if (l.hasSpeed()) b.put("spd", l.getSpeed());
            if (l.hasBearing()) b.put("hdg", l.getBearing());
            b.put("at", l.getTime() > 0 ? l.getTime() : now);
            b.put("src", "app");
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            if (bm != null) b.put("bat", bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY));
            int code = call(p, "POST", "/api/track", b.toString());
            if (code == 401) { p.edit().putBoolean("on", false).apply(); stopSelf(); }
        } catch (Exception ignored) {}
    }

    private void pollAlerts() throws Exception {
        SharedPreferences p = getSharedPreferences("sp", MODE_PRIVATE);
        long after = p.getLong("alertAt", 0);
        if (after == 0) { after = System.currentTimeMillis() - 60000; p.edit().putLong("alertAt", after).apply(); }
        String res = callGet(p, "/api/alerts?after=" + after);
        if (res == null) return;
        JSONArray list = new JSONObject(res).getJSONArray("list");
        long max = after;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        for (int i = 0; i < list.length(); i++) {
            JSONObject a = list.getJSONObject(i);
            long at = a.optLong("at", 0);
            if (at > max) max = at;
            Intent open = new Intent(this, MainActivity.class);
            PendingIntent pi = PendingIntent.getActivity(this, alertId, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification n = new NotificationCompat.Builder(this, CH_ALERT)
                    .setContentTitle("ServicePro")
                    .setContentText(a.optString("text", "New alert"))
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(a.optString("text", "New alert")))
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setDefaults(Notification.DEFAULT_ALL)
                    .setAutoCancel(true).setContentIntent(pi).build();
            nm.notify(alertId++, n);
        }
        if (max > after) p.edit().putLong("alertAt", max).apply();
    }

    private int call(SharedPreferences p, String method, String path, String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(p.getString("origin", "") + path).openConnection();
        c.setConnectTimeout(10000); c.setReadTimeout(15000);
        c.setRequestMethod(method);
        c.setRequestProperty("Authorization", "Bearer " + p.getString("token", ""));
        c.setRequestProperty("Content-Type", "application/json");
        c.setDoOutput(true);
        try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
        int code = c.getResponseCode();
        c.disconnect();
        return code;
    }

    private String callGet(SharedPreferences p, String path) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(p.getString("origin", "") + path).openConnection();
        c.setConnectTimeout(10000); c.setReadTimeout(15000);
        c.setRequestProperty("Authorization", "Bearer " + p.getString("token", ""));
        int code = c.getResponseCode();
        if (code == 401) { p.edit().putBoolean("on", false).apply(); stopSelf(); c.disconnect(); return null; }
        if (code != 200) { c.disconnect(); return null; }
        java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
        try (java.io.InputStream in = c.getInputStream()) { byte[] buf = new byte[4096]; int r; while ((r = in.read(buf)) > 0) bo.write(buf, 0, r); }
        c.disconnect();
        return bo.toString("UTF-8");
    }

    @Override public void onDestroy() {
        running = false;
        try { if (lm != null) lm.removeUpdates(this); } catch (Exception ignored) {}
        if (bg != null) bg.removeCallbacksAndMessages(null);
        if (thread != null) thread.quitSafely();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onProviderDisabled(String provider) {}
}
