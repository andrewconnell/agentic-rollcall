---
rule: image-alt-text
description: Use when images have no alt attribute or no other text alternative.
applies: Every site with images.
needs: content
---

# Images have a text alternative

## Fix

1. List the images without `alt`, and find where each comes from: a template, a component, content files or a CMS media library.
1. Look at each image, and write `alt` for what it does on that page:
   - **Information:** say what it shows, in a short sentence.
   - **Link or button:** say where it goes or what it does.
   - **Picture of text:** give the same text.
   - **Chart or diagram:** give the main point, with the details in the text nearby.
   - **Decoration, or a repeat of the text beside it:** use `alt=""`.

   ```html
   <img src="/team.jpg" alt="Five people around a whiteboard">
   <img src="/divider.svg" alt="">
   ```

1. Never use the file name or a generic word, and never guess. If you cannot view an image or tell its purpose, ask the owner.
1. Make components require the alternative, and use the media library's alt field where there is one.

## Check it worked

This prints the images that have no `alt`:

```sh
curl -sSfL https://example.com/ | tr '\r\n\t' '   ' | grep -oiE '<img[^>]*>' | grep -viE '[[:space:]]alt([=[:space:]/>])'
```

It prints nothing, unless an image is named another way, such as with `aria-label`. A `>` inside an attribute can make a false hit, so look at each one. Then read the new texts beside their images.

## What we did here

Nothing to do: each image of the site has an `alt` text.
