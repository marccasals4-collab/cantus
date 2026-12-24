package cat.cantus.faristol;

import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    AndroidShell shell;
    private boolean reading;
    private boolean stand;

    @Override public void onCreate(Bundle state) {
        registerPlugin(CantusDevice.class);
        super.onCreate(state);
        if (bridge == null) return;
        shell = new AndroidShell(this);
        if (state == null) {
            File[] files = getCacheDir().listFiles((dir, name) -> name.startsWith("cantus-transfer-"));
            if (files != null) for (File file : files) file.delete();
        }
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (reading) {
                    bridge.triggerWindowJSEvent("cantus-back");
                    return;
                }
                // Give dialogs and the tablet drawer a chance to handle Back.
                bridge.getWebView().evaluateJavascript(
                    "window.dispatchEvent(new Event('cantus-back',{cancelable:true}))",
                    unhandled -> {
                        if ("true".equals(unhandled) && !reading && !isFinishing()) moveTaskToBack(true);
                    });
            }
        });
    }

    // Hardware pedals can send navigation keys that WebView handles as scroll
    // or focus changes. Route them only while the full-page stand is active.
    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        if (stand && !event.isCtrlPressed() && !event.isAltPressed() && !event.isMetaPressed()) {
            String turn = switch (event.getKeyCode()) {
                case KeyEvent.KEYCODE_PAGE_DOWN, KeyEvent.KEYCODE_DPAD_RIGHT,
                     KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_MEDIA_NEXT,
                     KeyEvent.KEYCODE_SPACE -> "cantus-next";
                case KeyEvent.KEYCODE_PAGE_UP, KeyEvent.KEYCODE_DPAD_LEFT,
                     KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_MEDIA_PREVIOUS,
                     KeyEvent.KEYCODE_DEL -> "cantus-previous";
                default -> null;
            };
            if (turn != null) {
                if (event.getAction()==KeyEvent.ACTION_DOWN && event.getRepeatCount()==0)
                    bridge.triggerWindowJSEvent(turn);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    boolean canInstallNow() {
        return !reading && !isFinishing() && !isDestroyed() && hasWindowFocus();
    }

    void readingMode(boolean enabled, boolean pages) {
        stand = enabled && pages;
        reading = enabled;
        shell.reading(enabled);
        // A hardware keyboard can be routed through the IME even when it is hidden.
        // The stand has no text fields. Restore normal input for all other screens.
        if (stand) getWindow().addFlags(WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (enabled) {
            if (pages) {
                bridge.getWebView().requestFocus();
                bars.hide(WindowInsetsCompat.Type.ime());
            }
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            bars.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    @Override public void onConfigurationChanged(android.content.res.Configuration config) {
        super.onConfigurationChanged(config);
        if (shell!=null) shell.layout();
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus && shell!=null) shell.layout();
        if (focus && reading) readingMode(true, stand);
    }
}
