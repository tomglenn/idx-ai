package imgproc

import (
	"image"
	"image/color"
	"image/draw"
	"time"

	"golang.org/x/image/font"
	"golang.org/x/image/font/basicfont"
	"golang.org/x/image/math/fixed"
)

// OverlayClock adds a clock overlay to an image at the specified position
func OverlayClock(img image.Image, position string) image.Image {
	// Create a copy of the image
	bounds := img.Bounds()
	dst := image.NewRGBA(bounds)
	draw.Draw(dst, bounds, img, bounds.Min, draw.Src)

	// Get current time
	now := time.Now()
	timeStr := now.Format("15:04")

	// Calculate clock position
	clockX, clockY := getClockPosition(bounds, position)

	// Draw clock background (semi-transparent black rectangle)
	bgRect := image.Rect(clockX-2, clockY-8, clockX+40, clockY+8)
	bg := image.NewUniform(color.RGBA{0, 0, 0, 200})
	draw.Draw(dst, bgRect, bg, image.Point{}, draw.Over)

	// Draw clock text
	drawClockText(dst, timeStr, clockX, clockY)

	return dst
}

func getClockPosition(bounds image.Rectangle, position string) (x, y int) {
	width := bounds.Dx()
	height := bounds.Dy()

	switch position {
	case "top-left":
		return 2, 10
	case "top-right":
		return width - 42, 10
	case "bottom-left":
		return 2, height - 10
	case "bottom-right":
		return width - 42, height - 10
	default:
		return width - 42, 10 // Default to top-right
	}
}

func drawClockText(dst *image.RGBA, text string, x, y int) {
	// Use basic font for simplicity
	face := basicfont.Face7x13
	point := fixed.Point26_6{
		X: fixed.Int26_6(x * 64),
		Y: fixed.Int26_6(y * 64),
	}

	// Draw text in white
	white := color.RGBA{255, 255, 255, 255}
	d := &font.Drawer{
		Dst:  dst,
		Src:  image.NewUniform(white),
		Face: face,
		Dot:  point,
	}
	d.DrawString(text)
}
