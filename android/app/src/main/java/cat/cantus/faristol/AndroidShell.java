package cat.cantus.faristol;

import android.graphics.Color;
import android.os.Build;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.google.android.material.navigation.NavigationBarView;
import com.google.android.material.textfield.TextInputLayout;
import com.google.android.material.materialswitch.MaterialSwitch;

/** Owns the system insets, native sign-in and Android destinations. */
final class AndroidShell {
    interface Submit { void enter(String text, boolean remember); }
    private final MainActivity activity;
    private final FrameLayout root;
    private final View panes, status;
    private final NavigationBarView bottom, rail;
    private final int[] ids = {R.id.tab_book, R.id.tab_mass, R.id.tab_chords};
    private final WindowInsetsControllerCompat bars;
    private ScrollView login;
    private Submit submit;
    private boolean ready, reader, detail, blocked, keyboard;
    private int tab, top, left, right, base, ime;
    private boolean syncing;

    AndroidShell(MainActivity screen) {
        activity = screen;
        Window window = screen.getWindow();
        WindowCompat.setDecorFitsSystemWindows(window,false);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Build.VERSION.SDK_INT >= 26 ? Color.TRANSPARENT : 0xff143f36);
        if (Build.VERSION.SDK_INT >= 29) window.setNavigationBarContrastEnforced(false);
        bars = WindowCompat.getInsetsController(window,window.getDecorView());
        root = screen.findViewById(R.id.window_frame);
        panes = screen.findViewById(R.id.app_panes);
        status = screen.findViewById(R.id.status_background);
        bottom = screen.findViewById(R.id.tab_bottom);
        rail = screen.findViewById(R.id.tab_rail);
        for (NavigationBarView view : new NavigationBarView[]{bottom,rail}) {
            view.setSaveEnabled(false);
            view.setOnItemSelectedListener(item -> {
                if (syncing) return true;
                if (!ready || blocked || reader) return false;
                int dest = item.getItemId()==ids[0] ? 0 : item.getItemId()==ids[1] ? 1 : 2;
                if (dest != tab) view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                screen.getBridge().triggerWindowJSEvent("cantus-tab","{\"tab\":"+dest+"}");
                return true;
            });
        }
        screen.getBridge().getWebView().setBackgroundColor(0xfff7f5ef);
        panes.setAlpha(0f);
        ViewCompat.setOnApplyWindowInsetsListener(root,(view,insets)->{
            Insets safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            top=safe.top; base=safe.bottom; left=safe.left; right=safe.right;
            ime=insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            keyboard=insets.isVisible(WindowInsetsCompat.Type.ime()) && ime>base;
            layout();
            // The panes are already inset. Don't subtract the keyboard a second time in WebView.
            return WindowInsetsCompat.CONSUMED;
        });
        root.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            if (r-l!=or-ol || b-t!=ob-ot) layout();
        });
        root.post(()->{ layout(); ViewCompat.requestApplyInsets(root); });
    }

    private int dp(int value) {
        return Math.round(value*root.getResources().getDisplayMetrics().density);
    }

    private static void size(View view,int width,int height) {
        ViewGroup.LayoutParams lp=view.getLayoutParams();
        if (lp.width!=width || lp.height!=height) {
            lp.width=width; lp.height=height;
            view.setLayoutParams(lp);
        }
    }

    void layout() {
        bars.setAppearanceLightStatusBars(false);
        bars.setAppearanceLightNavigationBars(ready || login!=null);
        int height=root.getHeight(), width=root.getWidth();
        if (height==0 || width==0) return;
        int inset = keyboard ? ime : base;
        int space = height-top-inset;
        // Don't jump when transient system bars appear over the score.
        panes.setPadding(reader ? 0 : left,reader ? 0 : top,reader ? 0 : right,reader ? 0 : inset);
        size(status,-1,reader ? 0 : top);
        boolean landscape = width>height && (height-top-base)>=dp(295);
        boolean show = ready && (!detail || landscape) && !reader && !keyboard;
        rail.setVisibility(show && landscape ? View.VISIBLE : View.GONE);
        bottom.setVisibility(show && !landscape ? View.VISIBLE : View.GONE);
        if (login==null) return;
        login.setPadding(0,top,0,inset);
        View form=login.findViewById(R.id.login_form);
        int side=Math.max(left,right);
        int formWidth=Math.min(dp(506),Math.max(dp(120),width-2*side));
        size(form,formWidth,-2);
        int margin=formWidth<dp(350) ? dp(18) : dp(25);
        boolean compact=space<dp(535);
        form.setPadding(margin, compact ? dp(14) : Math.min(dp(56),Math.max(dp(24),space/18)),margin,dp(22));
        View hero=login.findViewById(R.id.login_hero);
        TextView brand=login.findViewById(R.id.login_brand);
        float scale=root.getResources().getConfiguration().fontScale;
        int logoHeight=compact ? 0 : dp(64);
        int min=logoHeight+Math.round(dp(compact?62:94)*Math.max(1f,scale))+dp(26);
        int max=compact ? dp(116) : dp(560);
        size(hero,-1,Math.max(min,Math.min(max,Math.round(space*.39f))));
        hero.setPadding(side,0,side,dp(18));
        login.findViewById(R.id.login_logo).setVisibility(compact ? View.GONE : View.VISIBLE);
        login.findViewById(R.id.login_subtitle).setVisibility(compact ? View.GONE : View.VISIBLE);
        brand.setTextSize(Math.min(compact ? 35f : 48f, (width-2*side)/(dp(1)*Math.max(1f,scale)*3.9f)));
        if (keyboard && login.findViewById(R.id.login_password).hasFocus()) {
            login.post(()->{
                if (login!=null && keyboard) {
                    View field=login.findViewById(R.id.login_field);
                    int y=((View)field.getParent()).getTop()+field.getTop();
                    login.scrollTo(0, Math.max(0, y-dp(18)));
                }
            });
        }
    }

    void reading(boolean value) {
        reader=value;
        layout();
        ViewCompat.requestApplyInsets(root);
    }

    void navigate(int page,boolean inDetail,boolean dialog) {
        tab=Math.min(2,Math.max(0,page));
        detail=inDetail;
        blocked=dialog;
        syncing=true;
        for (NavigationBarView nav : new NavigationBarView[]{bottom,rail}) {
            if (nav.getSelectedItemId()!=ids[tab]) nav.setSelectedItemId(ids[tab]);
            nav.setImportantForAccessibility(blocked ? View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS :
                View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            nav.setAlpha(blocked ? .55f : 1f);
        }
        syncing=false;
        if (!ready) {
            ready=true;
            root.findViewById(R.id.opening).setVisibility(View.GONE);
            submit=null;
            if (login!=null) {
                ((EditText)login.findViewById(R.id.login_password)).getText().clear();
                root.removeView(login);
                login=null;
            }
            panes.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            panes.setAlpha(0);
            panes.animate().alpha(1).setDuration(150).start();
            activity.getBridge().getWebView().requestFocus();
        }
        layout();
    }

    void showLogin(String error,Submit handler) {
        ready=false;
        reader=false;
        panes.animate().cancel();
        panes.setAlpha(0f);
        panes.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        if (login==null) {
            login=(ScrollView)activity.getLayoutInflater().inflate(R.layout.cantus_login,root,false);
            root.addView(login,root.indexOfChild(status));
            root.findViewById(R.id.opening).setVisibility(View.GONE);
            login.requestFocus();
        }
        submit=handler;
        TextInputLayout field=login.findViewById(R.id.login_field);
        EditText password=login.findViewById(R.id.login_password);
        MaterialSwitch remember=login.findViewById(R.id.remember);
        TextView hint=login.findViewById(R.id.login_hint);
        Button button=login.findViewById(R.id.login_submit);
        View progress=login.findViewById(R.id.login_progress);
        View choice=login.findViewById(R.id.login_choice);
        field.setEnabled(true);
        field.setError(error.isEmpty()?null:error);
        button.setEnabled(true);
        button.setText(R.string.login_submit);
        remember.setEnabled(true);
        progress.setVisibility(View.INVISIBLE);
        choice.setOnClickListener(v->{ if (remember.isEnabled()) remember.toggle(); });
        remember.setOnCheckedChangeListener((v,on)->hint.setText(on?R.string.login_offline:R.string.login_temporary));
        button.setOnClickListener(v->{
            if (submit==null) return;
            String value=password.getText().toString();
            if (value.isEmpty()) {
                field.setError(activity.getString(R.string.login_empty));
                password.requestFocus();
                bars.show(WindowInsetsCompat.Type.ime());
                return;
            }
            Submit pending=submit;
            submit=null;
            bars.hide(WindowInsetsCompat.Type.ime());
            field.setError(null);
            password.getText().clear();
            password.clearFocus();
            field.setEnabled(false);
            button.setEnabled(false);
            remember.setEnabled(false);
            button.setText(R.string.login_progress);
            progress.setVisibility(View.VISIBLE);
            pending.enter(value,remember.isChecked());
        });
        password.setOnEditorActionListener((v,action,event)->{
            if (action==EditorInfo.IME_ACTION_DONE || (event!=null && event.getKeyCode()==KeyEvent.KEYCODE_ENTER && event.getAction()==KeyEvent.ACTION_UP)) {
                button.performClick();
                return true;
            }
            return false;
        });
        layout();
        login.scrollTo(0,0);
    }
}
