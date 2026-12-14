import assert from "node:assert/strict";
import test from "node:test";
import {
  avatarUrl,
  coverBackdropUrl,
  coverCardSrcSet,
  coverCardUrl,
  coverHeroSrcSet,
  coverHeroUrl,
} from "../src/lib/cloudinary.ts";

const ORIGINAL =
  "https://res.cloudinary.com/demo/image/upload/v1234/kia-blog/cover.jpg";

test("card preset crops to 800x450 with smart gravity", () => {
  assert.equal(
    coverCardUrl(ORIGINAL),
    "https://res.cloudinary.com/demo/image/upload/w_800,h_450,c_fill,g_auto,f_auto,q_auto/v1234/kia-blog/cover.jpg",
  );
});

test("hero preset caps width at 1200 without cropping", () => {
  assert.equal(
    coverHeroUrl(ORIGINAL),
    "https://res.cloudinary.com/demo/image/upload/w_1200,c_limit,f_auto,q_auto/v1234/kia-blog/cover.jpg",
  );
});

test("unversioned Cloudinary URLs are transformed too", () => {
  assert.equal(
    coverCardUrl("https://res.cloudinary.com/demo/image/upload/kia-blog/cover.jpg"),
    "https://res.cloudinary.com/demo/image/upload/w_800,h_450,c_fill,g_auto,f_auto,q_auto/kia-blog/cover.jpg",
  );
});

test("non-Cloudinary URLs pass through unchanged", () => {
  const other = "https://example.com/images/cover.jpg";
  assert.equal(coverCardUrl(other), other);
  assert.equal(coverHeroUrl(other), other);
});

test("already-transformed URLs are not transformed again", () => {
  const transformed =
    "https://res.cloudinary.com/demo/image/upload/w_800,h_450,c_fill,g_auto,f_auto,q_auto/v1234/kia-blog/cover.jpg";
  assert.equal(coverCardUrl(transformed), transformed);
});

test("invalid or unsafe URLs pass through unchanged", () => {
  assert.equal(coverCardUrl("not-a-url"), "not-a-url");
  assert.equal(
    coverCardUrl("http://res.cloudinary.com/demo/image/upload/kia-blog/cover.jpg"),
    "http://res.cloudinary.com/demo/image/upload/kia-blog/cover.jpg",
  );
});

test("avatar preset is a 112px square crop", () => {
  assert.equal(
    avatarUrl(ORIGINAL),
    "https://res.cloudinary.com/demo/image/upload/w_112,h_112,c_fill,f_auto,q_auto/v1234/kia-blog/cover.jpg",
  );
  assert.equal(avatarUrl("https://example.com/a.jpg"), "https://example.com/a.jpg");
});

test("backdrop preset is a tiny 64px derivative", () => {
  assert.equal(
    coverBackdropUrl(ORIGINAL),
    "https://res.cloudinary.com/demo/image/upload/w_64,c_limit,f_auto,q_auto/v1234/kia-blog/cover.jpg",
  );
});

test("card and hero srcSets list width candidates", () => {
  assert.equal(
    coverCardSrcSet(ORIGINAL),
    "https://res.cloudinary.com/demo/image/upload/w_400,h_225,c_fill,g_auto,f_auto,q_auto/v1234/kia-blog/cover.jpg 400w, " +
      "https://res.cloudinary.com/demo/image/upload/w_800,h_450,c_fill,g_auto,f_auto,q_auto/v1234/kia-blog/cover.jpg 800w",
  );
  assert.match(coverHeroSrcSet(ORIGINAL), /640w, .*960w, .*1200w$/);
});

test("srcSets are undefined for non-Cloudinary sources", () => {
  assert.equal(coverCardSrcSet("https://example.com/c.jpg"), undefined);
  assert.equal(coverHeroSrcSet("not-a-url"), undefined);
});
