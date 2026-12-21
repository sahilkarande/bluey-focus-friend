package local.bluey;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.hardware.usb.UsbAccessory;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * Full-screen, always-on Bluey face.
 * Data arrives over USB from the laptop as an Android Open Accessory (no USB debugging needed),
 * or, as a fallback, over ws://127.0.0.1:8765 when adb reverse is set up.
 */
public class MainActivity extends Activity {
    private static final String ACTION_PERMISSION = "local.bluey.USB_PERMISSION";

    private WebView web;
    private boolean pageReady;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private UsbManager usb;
    private ParcelFileDescriptor pfd;
    private Thread reader;
    private volatile String latestState;                       // cursor updates: only the newest matters
    private final ConcurrentLinkedQueue<String> events = new ConcurrentLinkedQueue<>();

    private final BroadcastReceiver usbReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            UsbAccessory acc = i.getParcelableExtra(UsbManager.EXTRA_ACCESSORY);
            if (UsbManager.ACTION_USB_ACCESSORY_DETACHED.equals(i.getAction())) {
                closeAccessory();
            } else if (ACTION_PERMISSION.equals(i.getAction())
                    && i.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false) && acc != null) {
                openAccessory(acc);
            }
        }
    };

    private final Runnable pump = new Runnable() {
        @Override public void run() {
            if (pageReady) {
                StringBuilder js = new StringBuilder();
                String e;
                while ((e = events.poll()) != null) js.append("blueyFeed(").append(JSONObject.quote(e)).append(");");
                String s = latestState;
                latestState = null;
                if (s != null) js.append("blueyFeed(").append(JSONObject.quote(s)).append(");");
                if (js.length() > 0) web.evaluateJavascript(js.toString(), null);
            }
            ui.postDelayed(this, 16);
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        usb = (UsbManager) getSystemService(Context.USB_SERVICE);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(7, 9, 26));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        web.setWebViewClient(new android.webkit.WebViewClient() {
            @Override public void onPageFinished(WebView v, String url) { pageReady = true; }
        });
        setContentView(web);
        hideBars();
        web.loadUrl("file:///android_asset/index.html");

        IntentFilter f = new IntentFilter(ACTION_PERMISSION);
        f.addAction(UsbManager.ACTION_USB_ACCESSORY_DETACHED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(usbReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(usbReceiver, f);
        ui.post(pump);
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (pfd == null) findAccessory();   // opened from the launcher while already plugged in
    }

    private void handleIntent(Intent intent) {
        if (intent != null && UsbManager.ACTION_USB_ACCESSORY_ATTACHED.equals(intent.getAction())) {
            UsbAccessory acc = intent.getParcelableExtra(UsbManager.EXTRA_ACCESSORY);
            if (acc != null) { openAccessory(acc); return; }
        }
        findAccessory();
    }

    private void findAccessory() {
        UsbAccessory[] list = usb.getAccessoryList();
        if (list == null) return;
        for (UsbAccessory acc : list) {
            if (!"Bluey".equals(acc.getManufacturer())) continue;
            if (usb.hasPermission(acc)) {
                openAccessory(acc);
            } else {
                int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
                Intent i = new Intent(ACTION_PERMISSION).setPackage(getPackageName());
                usb.requestPermission(acc, PendingIntent.getBroadcast(this, 0, i, flags));
            }
            return;
        }
    }

    private synchronized void openAccessory(UsbAccessory acc) {
        if (pfd != null) return;
        pfd = usb.openAccessory(acc);
        if (pfd == null) return;
        final InputStream in = new FileInputStream(pfd.getFileDescriptor());
        reader = new Thread(() -> readLoop(in), "bluey-usb");
        reader.start();
    }

    private void readLoop(InputStream in) {
        byte[] buf = new byte[16384];
        StringBuilder line = new StringBuilder();
        try {
            int n;
            while ((n = in.read(buf)) > 0) {
                String chunk = new String(buf, 0, n, StandardCharsets.UTF_8);
                for (int i = 0; i < chunk.length(); i++) {
                    char ch = chunk.charAt(i);
                    if (ch != '\n') { line.append(ch); continue; }
                    String msg = line.toString();
                    line.setLength(0);
                    if (msg.startsWith("{\"t\":\"s\"")) latestState = msg;
                    else if (!msg.isEmpty()) events.add(msg);
                }
            }
        } catch (IOException ignored) {
        }
        ui.post(this::closeAccessory);
    }

    private synchronized void closeAccessory() {
        if (pfd == null) return;
        try { pfd.close(); } catch (IOException ignored) {}
        pfd = null;
        if (pageReady) web.evaluateJavascript("window.blueyLinkLost && blueyLinkLost()", null);
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    @Override protected void onPause() { web.onPause(); super.onPause(); }

    @Override
    protected void onDestroy() {
        ui.removeCallbacks(pump);
        unregisterReceiver(usbReceiver);
        closeAccessory();
        super.onDestroy();
    }
}
