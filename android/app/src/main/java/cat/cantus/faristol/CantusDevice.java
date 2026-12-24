package cat.cantus.faristol;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.*;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

// Only Cantus endpoints and opaque, app-private temporary files are exposed to the WebView.
@CapacitorPlugin(name = "CantusDevice")
public class CantusDevice extends Plugin {
    private static final String HOST = "https://cantus-repertori-compartit.loftydugong4.chatgpt.site";
    private static final int LIMIT = 90_000_000;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    private record Login(String ticket,String password,boolean remember) {}
    private final java.util.concurrent.atomic.AtomicReference<Login> login = new java.util.concurrent.atomic.AtomicReference<>();
    @Override protected void handleOnDestroy() { login.set(null); io.shutdown(); updates.shutdownNow(); }

    @PluginMethod public void credentials(PluginCall call) {
        login.set(null);
        MainActivity activity=(MainActivity)getActivity();
        activity.runOnUiThread(() -> activity.shell.showLogin(call.getString("error",""),(password,remember)->{
            // The bridge gets a single-use ticket. Only the native HTTPS login sends the password.
            String ticket=java.util.UUID.randomUUID().toString();
            login.set(new Login(ticket,password,remember));
            JSObject result=new JSObject();
            result.put("ticket",ticket);
            result.put("remember",remember);
            call.resolve(result);
        }));
    }

    @PluginMethod public void navigation(PluginCall call) {
        login.set(null);
        MainActivity activity=(MainActivity)getActivity();
        activity.runOnUiThread(() -> {
            activity.shell.navigate(call.getInt("tab",0),call.getBoolean("detail",false),call.getBoolean("blocked",false));
            call.resolve();
        });
    }

    @PluginMethod public void songMenu(PluginCall call) {
        MainActivity activity=(MainActivity)getActivity();
        activity.runOnUiThread(()->{
            if (!activity.canInstallNow()) {call.resolve();return;}
            activity.getBridge().getWebView().performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
            android.view.ContextThemeWrapper context=new android.view.ContextThemeWrapper(activity,R.style.CantusUi);
            com.google.android.material.bottomsheet.BottomSheetDialog sheet=
                new com.google.android.material.bottomsheet.BottomSheetDialog(context);
            android.widget.LinearLayout list=new android.widget.LinearLayout(context);
            list.setOrientation(android.widget.LinearLayout.VERTICAL);
            int unit=Math.round(8*context.getResources().getDisplayMetrics().density);
            list.setPadding(unit*2,unit,unit*2,unit*4);
            android.widget.TextView heading=new android.widget.TextView(context);
            heading.setText(call.getString("title","Cantus"));
            heading.setTextSize(21);
            heading.setMaxLines(3);
            heading.setTypeface(android.graphics.Typeface.SERIF,android.graphics.Typeface.BOLD);
            heading.setPadding(unit*2,unit*2,unit*2,unit*2);
            heading.setTextColor(0xff143f36);
            list.addView(heading);
            String[] labels={"Obre al faristol", "Obre l’assaig", "Afegeix a missa",
                call.getBoolean("favorite",false)?"Treu dels preferits":"Fes preferit", "Edita el cant"};
            int[] icons={R.drawable.nav_book,R.drawable.nav_chords,R.drawable.nav_mass,
                android.R.drawable.btn_star_big_on,android.R.drawable.ic_menu_edit};
            JSObject result=new JSObject();
            for(int i=0;i<labels.length;i++){
                if(i==0 && !call.getBoolean("score",false))continue;
                int index=i;
                com.google.android.material.button.MaterialButton btn=new com.google.android.material.button.MaterialButton(
                    context);
                btn.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xffeff5f0));
                btn.setTextColor(0xff143f36);
                btn.setIconTint(android.content.res.ColorStateList.valueOf(0xff17664f));
                btn.setText(labels[i]);
                btn.setAllCaps(false);
                btn.setTextSize(16);
                btn.setMinHeight(unit*7);
                btn.setGravity(android.view.Gravity.START|android.view.Gravity.CENTER_VERTICAL);
                btn.setIconResource(icons[i]);
                btn.setIconSize(unit*3);
                btn.setIconPadding(unit*2);
                btn.setOnClickListener(v->{result.put("index",index);sheet.dismiss();});
                list.addView(btn);
            }
            sheet.setContentView(list);
            sheet.setOnDismissListener(dialog->call.resolve(result));
            sheet.show();
            sheet.getBehavior().setState(com.google.android.material.bottomsheet.BottomSheetBehavior.STATE_EXPANDED);
        });
    }

    @PluginMethod public void version(PluginCall call) {
        JSObject info = new JSObject();
        info.put("name", BuildConfig.VERSION_NAME);
        info.put("code", BuildConfig.VERSION_CODE);
        call.resolve(info);
    }

    private final ExecutorService updates=Executors.newSingleThreadExecutor();
    private final java.util.concurrent.atomic.AtomicBoolean downloading=new java.util.concurrent.atomic.AtomicBoolean();
    @PluginMethod public void openUpdate(PluginCall call) {
        MainActivity activity=(MainActivity)getActivity();
        String version=call.getString("version","");
        try { AppUpdate.code(version); }
        catch (Exception e){call.reject("Versió incompatible.");return;}
        if(android.os.Build.VERSION.SDK_INT>=26 && !activity.getPackageManager().canRequestPackageInstalls()){
            Intent settings=new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:"+activity.getPackageName()));
            activity.runOnUiThread(()->{
                try {startActivityForResult(call,settings,"installPermission");}
                catch(Exception e){call.reject("Permet instal·lar actualitzacions des de Cantus als ajustos d’Android.");}
            });
        } else prepareUpdate(call);
    }
    @ActivityCallback private void installPermission(PluginCall call, ActivityResult result) {
        if (call==null)return;
        if(android.os.Build.VERSION.SDK_INT>=26 && !getActivity().getPackageManager().canRequestPackageInstalls()){
            call.reject("Instal·lació no autoritzada. Pots tornar-ho a provar quan vulguis.");
            return;
        }
        prepareUpdate(call);
    }
    private void prepareUpdate(PluginCall call) {
        if(!downloading.compareAndSet(false,true)){call.reject("Ja s’està baixant una actualització.");return;}
        MainActivity activity=(MainActivity)getActivity();
        updates.execute(()->{
            try {
                File apk=AppUpdate.prepare(activity,call.getString("version",""));
                activity.runOnUiThread(()->{
                    try {
                        if(!activity.canInstallNow()){
                            call.reject("Actualització a punt. Torna a prémer Actualitza quan acabis.");
                            return;
                        }
                        AppUpdate.installer(activity,apk);
                        call.resolve();
                    }catch(Exception e){call.reject("No s’ha pogut obrir l’instal·lador d’Android.");}
                    finally {downloading.set(false);}
                });
            }catch(Exception e){
                downloading.set(false);
                call.reject("No s’ha pogut baixar o verificar l’actualització. Torna-ho a provar.");
            }
        });
    }

    @PluginMethod public void reader(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            ((MainActivity)getActivity()).readingMode(call.getBoolean("active", false), call.getBoolean("pages", false));
            call.resolve();
        });
    }

    private File file(PluginCall call) throws IOException {
        String id = call.getString("id", "");
        if (!id.matches("[a-f0-9-]{36}")) throw new IOException();
        return new File(getContext().getCacheDir(), "cantus-transfer-" + id);
    }

    @PluginMethod public void append(PluginCall call) {
        try {
            File f = file(call);
            byte[] chunk = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            if (chunk.length > 393216 || f.length() + chunk.length > 200_000_000) throw new IOException();
            try (OutputStream out = new FileOutputStream(f, true)) { out.write(chunk); }
            call.resolve();
        } catch (Exception e) { call.reject("No s’ha pogut preparar el fitxer."); }
    }

    @PluginMethod public void chunk(PluginCall call) {
        try (RandomAccessFile in = new RandomAccessFile(file(call), "r")) {
            int offset = call.getInt("offset", 0);
            in.seek(offset);
            byte[] buffer = new byte[(int)Math.min(393216, in.length() - offset)];
            in.readFully(buffer);
            JSObject response = new JSObject();
            response.put("data", Base64.encodeToString(buffer, Base64.NO_WRAP));
            call.resolve(response);
        } catch (Exception e) { call.reject("No s’ha pogut llegir el fitxer."); }
    }

    @PluginMethod public void discard(PluginCall call) {
        try { file(call).delete(); call.resolve(); }
        catch (IOException e) { call.reject("Fitxer incorrecte."); }
    }

    private static void copy(InputStream input, OutputStream output, int limit) throws IOException {
        byte[] buffer = new byte[65536];
        int n;
        while ((n = input.read(buffer)) != -1) {
            limit -= n;
            if (limit < 0) throw new IOException();
            output.write(buffer, 0, n);
        }
    }

    @PluginMethod public void post(PluginCall call) {
        io.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String path = call.getString("path", "");
                if (!path.matches("/(login([?]remember=1)?|read|check|write|versions|backup|renew|forget)")) throw new IOException();
                File f = file(call);
                String value=call.getString("header", "");
                if (path.startsWith("/login")) {
                    Login pending=login.getAndSet(null);
                    if (pending==null || !pending.ticket().equals(value) || pending.remember()!=path.endsWith("?remember=1")
                            || f.exists()) throw new IOException();
                    value=pending.password();
                }
                byte[] header = value.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                long size = header.length + f.length();
                if (size > LIMIT || header.length > 1024) throw new IOException();
                conn = (HttpURLConnection)new URL(HOST + path).openConnection();
                if (path.equals("/login?remember=1")) conn.setRequestProperty("X-Cantus-Device","1");
                conn.setInstanceFollowRedirects(false);
                conn.setUseCaches(false);
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(45000);
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type","text/plain");
                conn.setDoOutput(true);
                conn.setFixedLengthStreamingMode((int)size);
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(header);
                    if (f.exists()) try (InputStream in = new FileInputStream(f)) { copy(in, out, LIMIT); }
                }
                int status = conn.getResponseCode();
                JSObject response = new JSObject();
                response.put("status", status);
                response.put("revision", conn.getHeaderField("X-Revision"));
                try (InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream()) {
                    if (status == 200 && (path.equals("/read") || path.equals("/backup"))) {
                        try (OutputStream out = new FileOutputStream(f)) { copy(in, out, LIMIT); }
                        response.put("length", f.length());
                    } else {
                        ByteArrayOutputStream text = new ByteArrayOutputStream();
                        if (in != null) copy(in, text, 65536);
                        response.put("text", text.toString("UTF-8"));
                    }
                }
                call.resolve(response);
            } catch (Exception e) { call.reject("Servei no disponible."); }
            finally { if (conn != null) conn.disconnect(); }
        });
    }

    @PluginMethod public void save(PluginCall call) {
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mime", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "Cantus"));
        startActivityForResult(call, picker, "chosen");
    }

    @ActivityCallback private void chosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) { call.resolve(); return; }
        Uri dest = result.getData().getData();
        io.execute(() -> {
            try (InputStream in = new FileInputStream(file(call));
                 OutputStream out = getContext().getContentResolver().openOutputStream(dest, "wt")) {
                copy(in, out, 200_000_000);
                call.resolve();
            } catch (Exception e) { call.reject("No s’ha pogut desar el fitxer."); }
        });
    }

    @PluginMethod public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                File f = file(call);
                String name = call.getString("name", "Cantus.pdf");
                PrintManager manager = (PrintManager)getActivity().getSystemService(Activity.PRINT_SERVICE);
                manager.print(name, new PrintDocumentAdapter() {
                    @Override public void onLayout(PrintAttributes old, PrintAttributes next, CancellationSignal signal,
                                                    LayoutResultCallback callback, Bundle extras) {
                        if (signal.isCanceled()) callback.onLayoutCancelled();
                        else callback.onLayoutFinished(new PrintDocumentInfo.Builder(name)
                            .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), false);
                    }
                    @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor dest,
                                                  CancellationSignal signal, WriteResultCallback callback) {
                        io.execute(() -> {
                            try (InputStream in = new FileInputStream(f);
                                 OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(dest)) {
                                copy(in, out, 200_000_000);
                                if (signal.isCanceled()) callback.onWriteCancelled();
                                else callback.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
                            } catch (Exception e) { callback.onWriteFailed("Error d’impressió."); }
                        });
                    }
                    @Override public void onFinish() { call.resolve(); }
                }, new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            } catch (Exception e) { call.reject("Impressió no disponible."); }
        });
    }
}
