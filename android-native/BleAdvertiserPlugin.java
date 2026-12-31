package com.runattend.ble;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.content.Context;
import android.os.Build;
import android.os.ParcelUuid;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/* Lets the lecturer's phone broadcast a short class code that student phones can scan for. */
@CapacitorPlugin(name = "BleAdvertiser", permissions = {
    @Permission(alias = "advertise", strings = { Manifest.permission.BLUETOOTH_ADVERTISE })
})
public class BleAdvertiserPlugin extends Plugin {
    private BluetoothLeAdvertiser advertiser;
    private AdvertiseCallback callback;

    @PluginMethod
    public void start(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31 && getPermissionState("advertise") != PermissionState.GRANTED) {
            requestPermissionForAlias("advertise", call, "permitted");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void permitted(PluginCall call) {
        if (getPermissionState("advertise") == PermissionState.GRANTED) begin(call);
        else call.reject("Bluetooth permission was not allowed");
    }

    private void begin(PluginCall call) {
        String uuid = call.getString("uuid");
        String data = call.getString("data", "");
        if (uuid == null || data.getBytes(StandardCharsets.UTF_8).length > 8) {
            call.reject("Give a uuid and data of up to 8 bytes");
            return;
        }
        try {
            BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
            if (adapter == null || !adapter.isEnabled()) { call.reject("Turn Bluetooth on"); return; }
            advertiser = adapter.getBluetoothLeAdvertiser();
            if (advertiser == null) { call.reject("This phone cannot broadcast over Bluetooth"); return; }
            end();
            AdvertiseSettings settings = new AdvertiseSettings.Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
                .setConnectable(false)
                .build();
            AdvertiseData payload = new AdvertiseData.Builder()
                .setIncludeDeviceName(false)
                .addServiceData(new ParcelUuid(UUID.fromString(uuid)), data.getBytes(StandardCharsets.UTF_8))
                .build();
            callback = new AdvertiseCallback() {
                @Override public void onStartSuccess(AdvertiseSettings s) { call.resolve(); }
                @Override public void onStartFailure(int code) { call.reject("Bluetooth broadcast failed (code " + code + ")"); }
            };
            advertiser.startAdvertising(settings, payload, callback);
        } catch (SecurityException | IllegalArgumentException e) {
            call.reject(e.getMessage());
        }
    }

    private void end() {
        try {
            if (advertiser != null && callback != null) advertiser.stopAdvertising(callback);
        } catch (SecurityException | IllegalStateException ignored) { }
        callback = null;
    }

    @PluginMethod
    public void stop(PluginCall call) { end(); call.resolve(); }

    /* hide the screen from screenshots while the class code is showing */
    @PluginMethod
    public void secure(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }

    /* true when a recent location came from a fake GPS app */
    @PluginMethod
    public void fakeGps(PluginCall call) {
        boolean fake = false;
        try {
            android.location.LocationManager lm = (android.location.LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            for (String provider : lm.getProviders(true)) {
                android.location.Location l = lm.getLastKnownLocation(provider);
                if (l == null || System.currentTimeMillis() - l.getTime() > 120000) continue;
                if (Build.VERSION.SDK_INT >= 31 ? l.isMock() : l.isFromMockProvider()) fake = true;
            }
        } catch (SecurityException ignored) { }
        call.resolve(new com.getcapacitor.JSObject().put("fake", fake));
    }

    @Override
    protected void handleOnDestroy() { end(); }
}
