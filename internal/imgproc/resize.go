package imgproc

import (
	"image"
	"image/draw"

	xdraw "golang.org/x/image/draw"
)

// ResizeTo64x64 resizes an image to exactly 64x64 pixels using Lanczos resampling
func ResizeTo64x64(src image.Image) image.Image {
	dst := image.NewRGBA(image.Rect(0, 0, 64, 64))
	xdraw.ApproxBiLinear.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Over, nil)
	return dst
}
