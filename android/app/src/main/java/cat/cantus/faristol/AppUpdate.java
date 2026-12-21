package cat.cantus.faristol;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import androidx.core.content.FileProvider;
import java.io.*;
import java.net.*;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;

/** Only verified newer builds of this package, signed by the installed signer. */
final class AppUpdate {
    private static final String RELEASES="https://github.com/marccasals4-collab/cantus/releases/download/";
    static int code(String version) throws IOException {
        if(!version.matches("[1-9][0-9]{0,3}([.](0|[1-9][0-9]?)){2}"))throw new IOException();
        String[] parts=version.split("[.]");
        int code=Integer.parseInt(parts[0])*10000+Integer.parseInt(parts[1])*100+Integer.parseInt(parts[2]);
        if(code<=BuildConfig.VERSION_CODE)throw new IOException();
        return code;
    }
    static Signature[] signers(PackageInfo info) throws IOException {
        if (info==null) throw new IOException();
        if (Build.VERSION.SDK_INT>=28) {
            if (info.signingInfo==null) throw new IOException();
            return info.signingInfo.getApkContentsSigners();
        }
        return info.signatures;
    }
    static boolean matches(MainActivity activity, File apk, String version) throws Exception {
        PackageManager manager=activity.getPackageManager();
        int flags=Build.VERSION.SDK_INT>=28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo candidate=manager.getPackageArchiveInfo(apk.getAbsolutePath(),flags);
        if(candidate==null || !activity.getPackageName().equals(candidate.packageName)
                || !version.equals(candidate.versionName))return false;
        long value=Build.VERSION.SDK_INT>=28 ? candidate.getLongVersionCode() : candidate.versionCode;
        if(value!=code(version))return false;
        Signature[] actual=signers(candidate), current=signers(manager.getPackageInfo(activity.getPackageName(),flags));
        return current!=null && current.length==1 && Arrays.equals(actual,current);
    }
    private static void download(File file,String version) throws IOException {
        URL url=new URL(RELEASES+"android-v"+version+"/Cantus-"+version+".apk");
        for(int hops=0;hops<5;hops++){
            String host=url.getHost();
            if(!url.getProtocol().equals("https")||url.getUserInfo()!=null||url.getPort()!=-1||
                !(host.equals("github.com") || host.equals("release-assets.githubusercontent.com") ||
                  host.equals("objects.githubusercontent.com") || host.equals("github-releases.githubusercontent.com")))
                throw new IOException();
            HttpsURLConnection conn=(HttpsURLConnection)url.openConnection();
            try {
                conn.setInstanceFollowRedirects(false);
                conn.setUseCaches(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("Accept-Encoding","identity");
                int status=conn.getResponseCode();
                if (status==301||status==302||status==303||status==307||status==308) {
                    url=new URL(url,conn.getHeaderField("Location"));
                    continue;
                }
                int max=100*1024*1024;
                long length=conn.getContentLengthLong();
                if(status!=200 || length>max)throw new IOException();
                try(InputStream in=conn.getInputStream();FileOutputStream stream=new FileOutputStream(file)){
                    byte[] buf=new byte[65536];
                    int n,total=0;
                    while((n=in.read(buf))!=-1) {
                        total+=n;
                        if(total>max || Thread.currentThread().isInterrupted())throw new IOException();
                        stream.write(buf,0,n);
                    }
                    if(total==0||(length>=0 && total!=length))throw new IOException();
                    return;
                }
            } finally {conn.disconnect();}
        }
        throw new IOException();
    }
    static File prepare(MainActivity activity,String version) throws Exception {
        code(version);
        File dir=new File(activity.getCacheDir(),"updates");
        if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException();
        File apk=new File(dir,"Cantus-"+version+".apk");
        if(apk.isFile() && matches(activity,apk,version))return apk;
        File[] previous=dir.listFiles();
        if(previous!=null)for(File entry:previous)entry.delete();
        File tmp=new File(dir,"pending.apk");
        try {
            download(tmp,version);
            if(!matches(activity,tmp,version)||!tmp.renameTo(apk))throw new IOException();
            return apk;
        } finally {tmp.delete();}
    }
    static void installer(MainActivity activity,File apk) {
        Uri uri=FileProvider.getUriForFile(activity,activity.getPackageName()+".fileprovider",apk);
        Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        activity.startActivity(intent);
    }
}
