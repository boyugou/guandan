package app.guandan;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.window.OnBackInvokedDispatcher;

public final class Main extends Activity {
  private WebView table;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    PackageInfo engine = WebView.getCurrentWebViewPackage();
    int major = 0;
    if (engine != null && engine.versionName != null) {
      try {
        major = Integer.parseInt(engine.versionName.split("\\.", 2)[0]);
      } catch (NumberFormatException ignored) {}
    }
    if (major < getResources().getInteger(R.integer.chrome)) {
      new AlertDialog.Builder(this).setMessage(R.string.old_webview)
          .setPositiveButton(android.R.string.ok, (dialog, which) -> finish())
          .setOnCancelListener(dialog -> finish()).show();
      return;
    }
    if (Build.VERSION.SDK_INT >= 33) {
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
          OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    }
    openTable();
  }

  private void openTable() {
    table = new WebView(this);
    table.setBackgroundColor(Color.rgb(28, 18, 11));
    WebSettings settings = table.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    settings.setGeolocationEnabled(false);
    // A web view makes every text larger by itself, as the system says, and lets it run over its neighbours.
    settings.setTextZoom(100);
    table.setWebChromeClient(new WebChromeClient());
    table.setWebViewClient(new Site(this));
    setContentView(table);
    table.loadUrl(Site.HOME);
  }

  @Override
  public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    if (!focused || table == null) return;
    if (Build.VERSION.SDK_INT >= 30) {
      WindowInsetsController bars = getWindow().getInsetsController();
      if (bars == null) return;
      bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      bars.hide(WindowInsets.Type.systemBars());
    } else {
      getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
          | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
    }
  }

  @Override
  public void onBackPressed() {
    back();
  }

  private void back() {
    if (table == null) {
      finish();
      return;
    }
    // Let the game dismiss just the top sheet or clear a selection, preserving the hand.
    table.evaluateJavascript("(() => {"
        + "if (!document.querySelector('[role=dialog],.hand .chosen')) return false;"
        + "window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true}));"
        + "return true; })()", handled -> {
          if (!"true".equals(handled)) moveTaskToBack(true);
        });
  }

  @Override
  protected void onPause() {
    if (table != null) table.onPause();
    super.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (table != null) table.onResume();
  }

  private void discard() {
    if (table == null) return;
    ((ViewGroup) table.getParent()).removeView(table);
    table.destroy();
    table = null;
  }

  void interrupted(WebView view) {
    if (view != table) return;
    discard();
    if (!isFinishing() && !isDestroyed()) {
      new AlertDialog.Builder(this).setMessage(R.string.interrupted)
          .setPositiveButton(R.string.again, (dialog, which) -> openTable())
          .setOnCancelListener(dialog -> finish()).show();
    }
  }

  @Override
  protected void onDestroy() {
    discard();
    super.onDestroy();
  }
}
