package com.servicepro.app;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

import java.util.ArrayList;

public class MainActivity extends BridgeActivity {

    /** What the ServicePro web page can call: window.ServiceProNative.startTracking(origin, token) */
    public class NativeBridge {
        @JavascriptInterface
        public void startTracking(String origin, String token) {
            SharedPreferences p = getSharedPreferences("sp", MODE_PRIVATE);
            p.edit().putString("origin", origin).putString("token", token).putBoolean("on", true).apply();
            runOnUiThread(() -> ensurePermissionsThenStart());
        }

        @JavascriptInterface
        public void stopTracking() {
            getSharedPreferences("sp", MODE_PRIVATE).edit().putBoolean("on", false).apply();
            runOnUiThread(() -> stopService(new Intent(MainActivity.this, TrackerService.class)));
        }

        @JavascriptInterface
        public boolean isTracking() {
            return TrackerService.running;
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new NativeBridge(), "ServiceProNative");
        }
    }

    private void ensurePermissionsThenStart() {
        ArrayList<String> need = new ArrayList<>();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            need.add(Manifest.permission.ACCESS_FINE_LOCATION);
            need.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            need.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (need.isEmpty()) {
            startTracker();
        } else {
            ActivityCompat.requestPermissions(this, need.toArray(new String[0]), 7711);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 7711
                && ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                && getSharedPreferences("sp", MODE_PRIVATE).getBoolean("on", false)) {
            startTracker();
        }
    }

    private void startTracker() {
        Intent i = new Intent(this, TrackerService.class);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(i);
        else startService(i);
    }
}
