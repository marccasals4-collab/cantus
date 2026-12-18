package cat.cantus.faristol;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    private boolean reading;

    @Override public void onCreate(Bundle state) {
        registerPlugin(CantusDevice.class);
        super.onCreate(state);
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

    void readingMode(boolean enabled) {
        reading = enabled;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (enabled) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            bars.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus && reading) readingMode(true);
    }
}
