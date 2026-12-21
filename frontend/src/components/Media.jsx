// A picture, or a silent looping video that uses the picture as its still.
// Visitors who ask for reduced motion only ever get the picture.
export default function Media({ image, video, alt, ...imgProps }) {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (video && !still) {
    return <video src={video} poster={image} aria-label={alt} autoPlay muted loop playsInline />;
  }
  return <img src={image} alt={alt} {...imgProps} />;
}
