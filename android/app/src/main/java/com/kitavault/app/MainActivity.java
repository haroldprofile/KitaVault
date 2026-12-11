package com.kitavault.app;

import android.app.Activity;
import android.content.Context;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    Bridge bridge = this.getBridge();
    WebView webView = bridge != null ? bridge.getWebView() : null;
    if (webView != null) {
      PrintBridge printBridge = new PrintBridge(this, webView);
      webView.addJavascriptInterface(printBridge, "KitaVaultPrint");
    }
  }

  private static final class PrintBridge {
    private final Activity activity;
    private final WebView webView;

    PrintBridge(Activity activity, WebView webView) {
      this.activity = activity;
      this.webView = webView;
    }

    @JavascriptInterface
    public boolean printCurrentPage(final String jobName) {
      final PrintManager printManager =
        (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
      if (printManager == null) {
        return false;
      }

      final String safeJobName =
        (jobName != null && !jobName.trim().isEmpty())
          ? jobName.trim()
          : "KitaVault Sticker Sheet";

      activity.runOnUiThread(
        new Runnable() {
          @Override
          public void run() {
            PrintDocumentAdapter adapter =
              webView.createPrintDocumentAdapter(safeJobName);
            PrintAttributes attrs = new PrintAttributes.Builder()
              .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
              .build();
            printManager.print(safeJobName, adapter, attrs);
          }
        }
      );

      return true;
    }
  }
}
