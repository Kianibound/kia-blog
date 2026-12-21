import {
  Module,
  type NestModule,
  type MiddlewareConsumer,
} from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { RolesModule } from './roles/roles.module';
import { PostsModule } from './posts/posts.module';
import { CategoriesModule } from './categories/categories.module';
import { TagsModule } from './tags/tags.module';
import { CommentsModule } from './comments/comments.module';
import { BookmarksModule } from './bookmarks/bookmarks.module';
import { PostLikesModule } from './post-likes/post-likes.module';
import { MediaModule } from './media/media.module';
import { AdminModule } from './admin/admin.module';
import { ContactModule } from './contact/contact.module';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ProxyAwareThrottlerGuard } from './common/guards/proxy-aware-throttler.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 100,
      },
    ]),
    UsersModule,
    AuthModule,
    RolesModule,
    PostsModule,
    CategoriesModule,
    TagsModule,
    CommentsModule,
    BookmarksModule,
    PostLikesModule,
    MediaModule,
    AdminModule,
    ContactModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      // Per-client-IP throttling behind the frontend server: the forwarded
      // x-client-ip is trusted only with a valid x-proxy-secret header
      // (PROXY_SHARED_SECRET), so direct callers cannot spoof it.
      provide: APP_GUARD,
      useClass: ProxyAwareThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((request: Request, response: Response, next: NextFunction) => {
        if (
          request.headers.authorization ||
          request.originalUrl.toLowerCase().startsWith('/auth/')
        ) {
          response.setHeader('Cache-Control', 'private, no-store');
          response.setHeader('Pragma', 'no-cache');
        } else if (
          request.method === 'GET' &&
          // Public, unauthenticated reads only: feed, article by slug and
          // taxonomy. Private sub-routes (mine/admin/by-id/comments) and
          // anything carrying credentials never match this allowlist.
          /^\/(posts|categories|tags)(\/[^/?#]+)?(\?|$)/.test(
            request.originalUrl,
          ) &&
          !/^\/(posts\/(mine|admin|by-id))(\/|\?|$)/.test(request.originalUrl)
        ) {
          response.setHeader(
            'Cache-Control',
            'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
          );
        }
        next();
      })
      .forRoutes('{*path}');
  }
}
