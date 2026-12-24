package cat.cantus.faristol;

import static org.junit.Assert.*;

import android.app.Instrumentation;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.pdf.PdfDocument;
import android.os.SystemClock;
import android.util.Base64;
import android.view.KeyEvent;
import android.view.View;
import android.widget.EditText;
import android.graphics.Bitmap;
import java.io.File;
import java.io.FileOutputStream;
import android.view.InputDevice;
import android.view.KeyCharacterMap;
import android.view.WindowInsets;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Run on a clean, portrait test emulator. Only the server replies are simulated. */
@RunWith(AndroidJUnit4.class)
public class FaristolTest {
    private final Instrumentation runner = InstrumentationRegistry.getInstrumentation();
    private MainActivity activity;
    private String windowState = "";

    private static byte[] book() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        PdfDocument pdf = new PdfDocument();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("cantus.json"));
            zip.write("""
                {"version":1,"songs":[{"id":"fixture","title":"Prova","author":"","notes":"",
                "moment":"Entrada","season":"Tot l’any","ref":"","art":1,"bpm":80,"shift":0,
                "favorite":false,"pdf":true}],"selected":"fixture","masses":[],"mass":""}
                """.getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
            Paint paint = new Paint();
            paint.setColor(Color.BLACK);
            zip.putNextEntry(new ZipEntry("0.pdf"));
            for (int page = 1; page <= 3; page++) {
                PdfDocument.Page p = pdf.startPage(new PdfDocument.PageInfo.Builder(595,842,page).create());
                for (int i=0; i<5; i++) p.getCanvas().drawLine(30,100+i*9,565,100+i*9,paint);
                p.getCanvas().drawCircle(85*page,118,5,paint);
                pdf.finishPage(p);
            }
            pdf.writeTo(zip);
        } finally { pdf.close(); }
        return bytes.toByteArray();
    }

    private String evaluate(String expr) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        runner.runOnMainSync(() -> activity.getBridge().getWebView().evaluateJavascript(
            expr, value -> { result.set(value); latch.countDown(); }));
        assertTrue("WebView response",latch.await(30, TimeUnit.SECONDS));
        return result.get();
    }

    private boolean js(String expr) throws Exception {
        return "true".equals(evaluate("Boolean(" + expr + ")"));
    }

    private void waitFor(String expr) throws Exception {
        long end = SystemClock.elapsedRealtime()+30000;
        while (!js(expr)) {
            if (SystemClock.elapsedRealtime()>end) fail("WebView timeout: "+expr+" "+windowState+" "+evaluate(
                "[innerWidth,innerHeight,document.querySelectorAll('.leafSlot:not(.waiting)').length,"+
                "Object.keys(localStorage).filter(k=>k.startsWith('page:ink1/fixture/')).map(k=>localStorage[k]),"+
                "window.turnsSeen,document.hasFocus()]"));
            SystemClock.sleep(300);
        }
    }

    private void checkScreen(boolean on) {
        long end = SystemClock.elapsedRealtime()+10000;
        AtomicBoolean awake = new AtomicBoolean();
        do {
            runner.runOnMainSync(() -> awake.set((activity.getWindow().getAttributes().flags
                & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)!=0));
            if (awake.get()==on) return;
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime()<end);
        fail("KEEP_SCREEN_ON expected "+on);
    }

    private boolean waitForImmersive() {
        AtomicBoolean ready = new AtomicBoolean();
        long end = SystemClock.elapsedRealtime()+15000;
        while (!ready.get()) {
            runner.runOnMainSync(() -> {
                WebView web = activity.getBridge().getWebView();
                WindowInsets insets = web.getRootWindowInsets();
                if (insets==null) return;
                windowState = "window="+web.hasWindowFocus()+" focus="+web.hasFocus()
                    +" status="+insets.isVisible(WindowInsets.Type.statusBars())
                    +" nav="+insets.isVisible(WindowInsets.Type.navigationBars())
                    +" ime="+insets.isVisible(WindowInsets.Type.ime());
                ready.set(web.hasWindowFocus() && web.hasFocus()
                    && !insets.isVisible(WindowInsets.Type.statusBars())
                    && !insets.isVisible(WindowInsets.Type.navigationBars())
                    && !insets.isVisible(WindowInsets.Type.ime()));
            });
            if (SystemClock.elapsedRealtime()>end) break;
            SystemClock.sleep(120);
        }
        return ready.get();
    }

    private void pedalPress(boolean system) {
        long start = SystemClock.uptimeMillis();
        for (int action : new int[]{KeyEvent.ACTION_DOWN,KeyEvent.ACTION_UP}) {
            KeyEvent key = new KeyEvent(start,SystemClock.uptimeMillis(),action,KeyEvent.KEYCODE_PAGE_DOWN,
                0,0,KeyCharacterMap.VIRTUAL_KEYBOARD,0,0,InputDevice.SOURCE_KEYBOARD);
            if (system) {
                assertTrue("Android accepted the keyboard event",runner.getUiAutomation().injectInputEvent(key,true));
                if (action==KeyEvent.ACTION_DOWN) SystemClock.sleep(60);
            } else {
                runner.runOnMainSync(() -> assertTrue("Page Down handled by the activity",activity.dispatchKeyEvent(key)));
            }
        }
    }

    private void tap(float fraction) {
        runner.runOnMainSync(() -> {
            WebView web = activity.getBridge().getWebView();
            long start = SystemClock.uptimeMillis();
            for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
                MotionEvent event = MotionEvent.obtain(start,SystemClock.uptimeMillis(),action,
                    web.getWidth()*fraction,web.getHeight()*0.5f,0);
                web.dispatchTouchEvent(event);
                event.recycle();
            }
        });
    }

    private void capture(String label) throws Exception {
        if (!"before".equals(InstrumentationRegistry.getArguments().getString("phase"))) return;
        SystemClock.sleep(850);
        Bitmap screen=runner.getUiAutomation().takeScreenshot();
        if (screen==null) return;
        try (FileOutputStream stream=new FileOutputStream(new File(activity.getExternalFilesDir(null),"check-"+label+".png"))) {
            screen.compress(Bitmap.CompressFormat.PNG,100,stream);
        } finally {screen.recycle();}
    }

    private void waitNative(int resource) {
        long end=SystemClock.elapsedRealtime()+25000;
        AtomicBoolean visible=new AtomicBoolean();
        while (!visible.get()) {
            runner.runOnMainSync(()->{
                View v=activity.findViewById(resource);
                visible.set(v!=null && v.isShown() && v.getWidth()>0 && v.isEnabled());
            });
            if (SystemClock.elapsedRealtime()>end) fail("Missing Android control "+resource);
            if (!visible.get()) SystemClock.sleep(200);
        }
    }

    private void openBook(boolean update) throws Exception {
        waitNative(R.id.tab_bottom);
        waitFor("document.querySelector('.withShell .song')");
        if (!update) {
            capture("book");
            js("document.querySelector('.song .item').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))");
            SystemClock.sleep(650);
            capture("menu");
            runner.getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK);
            SystemClock.sleep(750);
            runner.runOnMainSync(()->activity.findViewById(R.id.tab_bottom).findViewById(R.id.tab_mass).performClick());
            waitFor("document.querySelector('.page h1')?.textContent==='Misses'");
            runner.runOnMainSync(()->activity.getOnBackPressedDispatcher().onBackPressed());
            waitFor("document.querySelector('.withShell .song')");
        }
        if (js("innerWidth<=800")) {
            assertTrue(js("document.documentElement.scrollWidth===innerWidth && !document.querySelector('.reader')"));
            js("document.querySelector('.phoneLibrary .item').click()");
        }
        waitFor("document.querySelector('button[title=\"Mode missa\"]')");
        if (!update) {
            waitFor("document.querySelector('.notation canvas')?.clientWidth>200 && !document.querySelector('.engraving .loading')");
            capture("reader");
        }
    }

    private void checkKeyboard() throws Exception {
        if (android.os.Build.VERSION.SDK_INT!=35 || !"before".equals(InstrumentationRegistry.getArguments().getString("phase"))) return;
        // The small CI phone is set to show the soft keyboard even with a hardware keyboard.
        runner.runOnMainSync(()->{
            View edit=activity.findViewById(R.id.login_password);
            assertTrue(edit.requestFocus());
            edit.post(()->edit.getWindowInsetsController().show(WindowInsets.Type.ime()));
        });
        long end=SystemClock.elapsedRealtime()+15000;
        AtomicBoolean onscreen=new AtomicBoolean();
        while (!onscreen.get() && SystemClock.elapsedRealtime()<end) {
            SystemClock.sleep(200);
            runner.runOnMainSync(()->{
                WindowInsets insets=activity.findViewById(R.id.window_frame).getRootWindowInsets();
                onscreen.set(insets!=null && insets.isVisible(WindowInsets.Type.ime()));
            });
        }
        capture("keyboard");
        assertTrue("Android keyboard opened",onscreen.get());
        runner.runOnMainSync(()->{
            View root=activity.findViewById(R.id.window_frame);
            WindowInsets insets=root.getRootWindowInsets();
            int bottom=root.getHeight()-insets.getInsets(WindowInsets.Type.ime()).bottom;
            int top=insets.getInsets(WindowInsets.Type.statusBars()).top;
            for (int id:new int[]{R.id.login_password,R.id.login_submit}) {
                View control=activity.findViewById(id);
                int[] xy=new int[2];
                control.getLocationInWindow(xy);
                assertTrue("Control fits above keyboard",xy[1]>=top && xy[1]+control.getHeight()<=bottom);
            }
        });
    }

    private void UriCheck(MainActivity app,File local) {
        android.net.Uri uri=androidx.core.content.FileProvider.getUriForFile(app,app.getPackageName()+".fileprovider",local);
        assertEquals("content",uri.getScheme());
        assertTrue(uri.getPath().endsWith("/trial.apk"));
    }

    @Test public void readAndTurn() throws Exception {
        String phase = InstrumentationRegistry.getArguments().getString("phase", "debug");
        boolean update = phase.equals("after");
        assertEquals(phase.equals("debug") ? "cat.cantus.faristol.debug" : "cat.cantus.faristol",
            runner.getTargetContext().getPackageName());
        byte[] zip = book();
        Intent launch = new Intent(runner.getTargetContext(),MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        activity = (MainActivity)runner.startActivitySync(launch);
        try {
            if (phase.equals("verify")) {
                File dir=activity.getExternalFilesDir(null);
                int next=BuildConfig.VERSION_CODE+1;
                String version=(next/10000)+"."+(next/100%100)+"."+(next%100);
                assertTrue("Newer signed Cantus accepted",AppUpdate.matches(activity,new File(dir,"trial.apk"),version));
                assertFalse("Different signer rejected",AppUpdate.matches(activity,new File(dir,"other.apk"),version));
                assertFalse("Different version rejected",AppUpdate.matches(activity,new File(dir,"trial.apk"),"100.1.1"));
                File local=new File(activity.getCacheDir(),"updates/trial.apk");
                UriCheck(activity,local);
                return;
            }
            if (update) {
                // A new process with a newer version and no network or server stub.
                openBook(true);
                assertEquals("fixture",evaluate("localStorage['cantus:last']").replace("\"", ""));
                js("document.querySelector('button[title=\"Mode missa\"]').click()");
                waitFor("document.querySelector('.leafSlot:not(.waiting) canvas')?.clientWidth>200");
                waitFor("Object.keys(localStorage).some(k=>k.startsWith('page:ink1/fixture/') && localStorage[k]==='1')");
                waitFor("document.querySelector('.leafSlot:not(.waiting) .ink path[d]')");
                checkScreen(true);
                return;
            }
            waitFor("window.Capacitor?.nativePromise");
            waitNative(R.id.login_submit);
            capture("login");
            runner.runOnMainSync(()->{
                View form=activity.findViewById(R.id.login_form);
                View root=activity.findViewById(R.id.window_frame);
                int[] xy=new int[2];
                form.getLocationInWindow(xy);
                assertTrue("Centred login",Math.abs(2*xy[0]+form.getWidth()-root.getWidth())<=2);
                assertTrue("Full-width login", activity.findViewById(R.id.login).getWidth()==root.getWidth());
                assertTrue("Native password",activity.findViewById(R.id.login_password) instanceof EditText);
                activity.findViewById(R.id.login_choice).performClick();
                assertFalse(((android.widget.CompoundButton)activity.findViewById(R.id.remember)).isChecked());
                activity.findViewById(R.id.login_choice).performClick();
            });
            checkKeyboard();
            assertTrue(js("""
                (() => {
                  const cap=window.Capacitor, original=cap.nativePromise.bind(cap)
                  cap.nativePromise=async (plugin,op,o)=>{
                    if(plugin!=='CantusDevice' || op!=='post') return original(plugin,op,o)
                    if(o.path==='/login?remember=1') {
                      if(o.header==='fixture'||o.header.length!==36)throw Error('Expected single-use ticket')
                      return {status:200,text:JSON.stringify({device:'a'.repeat(72),token:(Date.now()+3600000)+'.fixture'})}
                    }
                    if(o.path==='/check') return {status:200,text:'fixture'}
                    if(o.path==='/read'){
                      await original(plugin,'append',{id:o.id,data:'%s'})
                      return {status:200,length:%d,revision:'fixture'}
                    }
                    throw Error('unexpected request')
                  }
                  window.turnsSeen=0
                  window.addEventListener('cantus-next',()=>window.turnsSeen++)
                  return true
                })()
                """.formatted(Base64.encodeToString(zip,Base64.NO_WRAP),zip.length)));
            runner.runOnMainSync(()->{
                ((EditText)activity.findViewById(R.id.login_password)).setText("fixture");
                activity.findViewById(R.id.login_submit).performClick();
            });
            openBook(false);
            js("document.querySelector('button[title=\"Mode missa\"]').click()");
            waitFor("document.querySelector('.leafSlot:not(.waiting) canvas')?.clientWidth>200");
            checkScreen(true);
            String atPage = "Object.keys(localStorage).some(k=>k.startsWith('page:ink1/fixture/') && localStorage[k]==='%d')";
            waitFor(atPage.formatted(0));
            waitFor("innerHeight>innerWidth && document.hasFocus()");
            boolean immersive = waitForImmersive();
            pedalPress(false);
            waitFor(atPage.formatted(1));
            assertTrue(js("window.turnsSeen===1"));
            tap(0.13f);
            waitFor(atPage.formatted(0));
            // Also go through Android's input dispatcher with the IME hidden.
            pedalPress(true);
            waitFor(atPage.formatted(1));
            assertTrue(js("window.turnsSeen===2"));
            if (phase.equals("before")) {
                tap(0.5f);
                String annotate = "[...document.querySelectorAll('.standBar button')].find(b=>b.textContent.trim()==='Anota')";
                waitFor(annotate);
                js(annotate+".click()");
                waitFor("document.querySelector('.leafSlot:not(.waiting) .ink')?.style.pointerEvents==='auto'");
                tap(0.5f);
                waitFor("document.querySelector('.leafSlot:not(.waiting) .ink path[d]')");
                js("[...document.querySelectorAll('.standBar button')].find(b=>b.textContent.trim()==='Fet').click()");
                waitFor("!document.querySelector('.standBar')");
            }
            runner.runOnMainSync(() -> activity.getOnBackPressedDispatcher().onBackPressed());
            waitFor("document.querySelector('.standTop button')");
            runner.runOnMainSync(() -> activity.getOnBackPressedDispatcher().onBackPressed());
            waitFor("!document.querySelector('.stand')");
            checkScreen(false);
            assertTrue(windowState,immersive);
        } finally {
            runner.runOnMainSync(activity::finish);
        }
    }
}
