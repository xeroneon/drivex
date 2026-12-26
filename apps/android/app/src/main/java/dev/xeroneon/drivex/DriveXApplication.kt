package dev.xeroneon.drivex

import android.app.Application
import androidx.room.Room
import androidx.room.migration.Migration
import coil.ImageLoader
import coil.ImageLoaderFactory
import dev.xeroneon.drivex.auth.AppPrefs
import dev.xeroneon.drivex.auth.TokenStore
import dev.xeroneon.drivex.data.ApiClient
import dev.xeroneon.drivex.data.NodeCacheDatabase
import dev.xeroneon.drivex.data.NodesRepository
import dev.xeroneon.drivex.upload.ShareInbox
import dev.xeroneon.drivex.upload.UploadManager
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

private val CACHE_MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE cached_nodes ADD COLUMN starred INTEGER NOT NULL DEFAULT 0")
    }
}

private val CACHE_MIGRATION_2_3 = object : Migration(2, 3) {
    override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE cached_nodes ADD COLUMN readOnly INTEGER NOT NULL DEFAULT 0")
        db.execSQL("ALTER TABLE cached_folders ADD COLUMN readOnly INTEGER NOT NULL DEFAULT 0")
    }
}

class DriveXApplication : Application(), ImageLoaderFactory {
    lateinit var prefs: AppPrefs
        private set
    lateinit var tokens: TokenStore
        private set
    lateinit var api: ApiClient
        private set
    lateinit var repo: NodesRepository
        private set
    lateinit var uploads: UploadManager
        private set
    lateinit var inbox: ShareInbox
        private set

    override fun onCreate() {
        super.onCreate()
        prefs = AppPrefs(this)
        tokens = TokenStore(this)
        api = ApiClient()
        val db = Room.databaseBuilder(applicationContext, NodeCacheDatabase::class.java, "drivex-cache.db")
            .addMigrations(CACHE_MIGRATION_1_2, CACHE_MIGRATION_2_3)
            .build()
        repo = NodesRepository(db.nodeDao())
        inbox = ShareInbox(this)
        uploads = UploadManager(this, api, prefs, tokens)
        uploads.initialize()
    }

    /** Coil image loader: adds the bearer token to same-origin API requests. */
    override fun newImageLoader(): ImageLoader = ImageLoader.Builder(this)
        .okHttpClient {
            OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(60, TimeUnit.SECONDS)
                .addInterceptor { chain ->
                    val request = chain.request()
                    val origin = prefs.origin()?.trimEnd('/')
                    val token = tokens.readToken()
                    val url = request.url.toString()
                    if (token != null && origin != null && url.startsWith("$origin/api/v1/")) {
                        chain.proceed(
                            request.newBuilder().header("Authorization", "Bearer $token").build(),
                        )
                    } else {
                        chain.proceed(request)
                    }
                }
                .build()
        }
        .crossfade(true)
        .build()
}
