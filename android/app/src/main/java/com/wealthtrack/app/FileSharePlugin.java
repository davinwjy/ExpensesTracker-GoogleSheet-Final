package com.wealthtrack.app;

import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/**
 * Hands a file made by the web app (e.g. the Excel export) to Android's share sheet,
 * so the user can save it to Files / Drive or open it in Google Sheets.
 * WebView downloads via <a download> don't work inside the app.
 */
@CapacitorPlugin(name = "WTFileShare")
public class FileSharePlugin extends Plugin {

    @PluginMethod
    public void share(PluginCall call) {
        String base64 = call.getString("base64");
        String fileName = call.getString("fileName", "export.bin");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String title = call.getString("title", "Share file");
        if (base64 == null || base64.isEmpty()) {
            call.reject("No file data.");
            return;
        }

        try {
            String safeName = fileName.replaceAll("[\\\\/:*?\"<>|]", "_");
            File dir = new File(getContext().getCacheDir(), "exports");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("Cannot create export folder.");
                return;
            }
            File file = new File(dir, safeName);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(base64, Base64.DEFAULT));
            }

            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                file
            );
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mimeType);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_SUBJECT, safeName);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(send, title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);

            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not share file: " + e.getMessage());
        }
    }
}
