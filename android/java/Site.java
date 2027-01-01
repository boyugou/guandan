package app.guandan;

import android.content.Intent;
import android.net.Uri;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

// One private origin keeps the game and its saved match available without a network.
final class Site extends WebViewClient {
  private static final String HOST = "appassets.androidplatform.net";
  static final String HOME = "https://" + HOST + "/index.html";
  private final Main activity;

  Site(Main activity) {
    this.activity = activity;
  }

  @Override
  public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
    Uri address = request.getUrl();
    String path = address.getPath();
    if (!"https".equals(address.getScheme()) || !HOST.equals(address.getAuthority())
        || !"GET".equals(request.getMethod()) || path == null || path.contains("..")
        || !path.matches("/[A-Za-z0-9_./-]+")) return missing();
    try {
      String mime = type(path);
      return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
          activity.getAssets().open("web" + path));
    } catch (IOException e) {
      return missing();
    }
  }

  private static WebResourceResponse missing() {
    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
  }

  private static String type(String path) {
    switch (path.substring(path.lastIndexOf('.') + 1)) {
      case "html": return "text/html";
      case "js": return "text/javascript";
      case "css": return "text/css";
      case "webmanifest": return "application/manifest+json";
      case "wasm": return "application/wasm";
      case "woff2": return "font/woff2";
      case "webp": return "image/webp";
      case "png": return "image/png";
      case "svg": return "image/svg+xml";
      case "m4a": return "audio/mp4";
      case "mp4": return "video/mp4";
      case "glb": return "model/gltf-binary";
      default: return "application/octet-stream";
    }
  }

  @Override
  public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
    Uri address = request.getUrl();
    if (HOME.equals(address.toString())) return false;
    if (!request.isForMainFrame() || !HOME.equals(view.getUrl())) return true;
    if ("guandan-awake".equals(address.getScheme())) {
      view.setKeepScreenOn("on".equals(address.getSchemeSpecificPart()));
      return true;
    }
    // An explicit invite tap is the only route out of the app. No general JavaScript interface.
    if (request.hasGesture() && "guandan-share".equals(address.getScheme())) {
      String link = address.getSchemeSpecificPart();
      if (link != null && link.matches("https://boyugou\\.github\\.io/guandan/play/#r=[a-zA-Z0-9_-]{22}")) {
        Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link);
        activity.startActivity(Intent.createChooser(share, activity.getString(R.string.invite)));
      }
    }
    return true;
  }

  @Override
  public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
    activity.interrupted(view);
    return true;
  }
}
