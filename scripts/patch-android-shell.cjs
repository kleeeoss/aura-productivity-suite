const fs = require('fs');
const path = require('path');

const androidRoot = path.join(__dirname, '..', 'src-tauri', 'gen', 'android', 'app', 'src', 'main');
const mainActivityPath = path.join(androidRoot, 'java', 'com', 'aura', 'app', 'MainActivity.kt');
const manifestPath = path.join(androidRoot, 'AndroidManifest.xml');

const desiredMainActivity = `package com.aura.app

import android.graphics.Color
import android.os.Bundle
import android.view.View
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.parseColor("#0c0d10"))
    )
    super.onCreate(savedInstanceState)

    val contentView: View? = findViewById(android.R.id.content)
    contentView?.let { rootView ->
      rootView.setBackgroundColor(Color.parseColor("#0c0d10"))
      ViewCompat.setOnApplyWindowInsetsListener(rootView) { view, windowInsets ->
        val systemBars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars())
        val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
        val bottomInset = maxOf(systemBars.bottom, ime.bottom)
        view.setPadding(systemBars.left, systemBars.top, systemBars.right, bottomInset)
        WindowInsetsCompat.CONSUMED
      }
      ViewCompat.requestApplyInsets(rootView)
    }
  }
}
`;

if (fs.existsSync(mainActivityPath)) {
  const current = fs.readFileSync(mainActivityPath, 'utf8');
  if (current !== desiredMainActivity) {
    fs.writeFileSync(mainActivityPath, desiredMainActivity, 'utf8');
    console.log('[OK] Patched MainActivity.kt with edge-to-edge & IME insets handling.');
  }
}

if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('android:windowSoftInputMode="adjustResize"')) {
    manifest = manifest.replace(
      'android:launchMode="singleTask"',
      'android:launchMode="singleTask"\n            android:windowSoftInputMode="adjustResize"'
    );
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log('[OK] Patched AndroidManifest.xml with windowSoftInputMode="adjustResize".');
  }
}
