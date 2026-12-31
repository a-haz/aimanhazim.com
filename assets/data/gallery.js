/* Gallery. Newest first. While the list is empty the page says "More soon."
   Put files in /assets/img/gallery/ (images) or /assets/video/ (videos),
   then add a block like one of these:

   {
     type: "image",
     src: "/assets/img/gallery/example.jpg",
     w: 1600, h: 1067,                  // the size, so the layout does not jump
     alt: "What is in the photo",
     caption: "Place, month",           // optional
     date: "2026-01"                    // optional
   },
   {
     type: "video",
     src: "/assets/video/example.mp4",  // self-hosted mp4 (H.264) or webm
     webm: "/assets/video/example.webm",// optional second source
     poster: "/assets/img/gallery/example-poster.jpg", // shown until played
     w: 1920, h: 1080,
     alt: "What happens in the clip",
     loop: true,                        // optional
     caption: "Place, month",           // optional
     date: "2026-01"                    // optional
   },
   {
     type: "text",
     text: ["A line or two, on its own.", "A second paragraph if you need one."],
     caption: "Place, month",           // optional
     date: "2026-01"                    // optional
   }, */
window.AH_GALLERY = [
  {
    type: "image",
    src: "/assets/img/gallery/library-run.webp",
    srcset: "/assets/img/gallery/library-run-480.webp 480w, /assets/img/gallery/library-run-768.webp 768w, /assets/img/gallery/library-run-1200.webp 1200w, /assets/img/gallery/library-run.webp 1280w",
    sizes: "(max-width: 760px) calc(100vw - 48px), (min-width: 848px) 388px, calc(50vw - 36px)",
    w: 1280, h: 1440,
    alt: "Six moments from one simulated walk through a library. Each row shows the same view four ways: the camera image, two colour-coded label maps, and depth.",
    caption: "One run through a simulated library",
    date: "2026-10"
  },
  {
    type: "text",
    text: ["A first test of the gallery.", "Pictures, short notes and clips can all go here, side by side."],
    caption: "Note",
    date: "2026-10"
  },
  {
    type: "text",
    text: "Most of the work happens in simulation first. The real robot comes after.",
    date: "2026-10"
  }
];
