// Puts a photo beside a sign-in style page on wide screens; phones show the form alone.
export default function PhotoSide({ image, children }) {
  return (
    <div className="hm-side">
      <div className="hm-side__media" aria-hidden="true"><img src={image} alt="" /></div>
      <div className="hm-side__body">{children}</div>
    </div>
  );
}
