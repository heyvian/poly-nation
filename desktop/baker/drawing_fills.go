package main

import (
	"bufio"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

const fillTileSize = 8
const fillChunkSize = 48
const clipTolerance = 1e-7

type sheetPoint [3]float64

type sheetPlane struct {
	x, y, z, level float64
}

func (p sheetPlane) distance(v sheetPoint) float64 {
	return v[0]*p.x + v[1]*p.y + v[2]*p.z - p.level
}

func (p sheetPlane) reverse() sheetPlane {
	return sheetPlane{-p.x, -p.y, -p.z, -p.level}
}

type fillPaint struct {
	rgb, role int
	opacity   float64
}

type fillFace struct {
	corners                [3]sheetPoint
	minX, maxX, minY, maxY float64
	far, near              float64
	ux, uy, vx, vy, zu, zv float64
	paint                  int
}

type fillSheet struct {
	width, height float64
	columns, rows int
	rasterColumns int
	rasterRows    int
	resolution    float64
	crop          []sheetPlane
	faces         []fillFace
	palette       []fillPaint
	owners        []uint32
	offsets       []int
	tileFaces     []uint32
}

// Read the packed double-precision sheet coordinates directly into polygon records.
// Face zero is reserved for raster samples that have no owner.
func readFillSheet(input io.Reader) (*fillSheet, error) {
	r := bufio.NewReaderSize(input, 64<<10)
	readNumber := func() float64 {
		var bytes [8]byte
		if _, err := io.ReadFull(r, bytes[:]); err != nil {
			return math.NaN()
		}
		return math.Float64frombits(binary.LittleEndian.Uint64(bytes[:]))
	}
	width, height := readNumber(), readNumber()
	cols, rows, resolution := readNumber(), readNumber(), readNumber()
	faceCount, paintCount, planeCount := readNumber(), readNumber(), readNumber()
	inRange := func(v, min, max float64) bool { return v >= min && v <= max }
	integer := func(v, min, max float64) bool { return inRange(v, min, max) && math.Trunc(v) == v }
	invalid := errors.New("invalid drawing coordinates or dimensions")
	if !inRange(width, 1, 120000) || !inRange(height, 1, 120000) ||
		!integer(cols, 0, 2e6) || !integer(rows, 0, 2e6) || cols*rows > 2e6 ||
		!inRange(resolution, 0, 1) || !integer(faceCount, 0, 4e6) ||
		!integer(paintCount, 0, 500000) || !integer(planeCount, 0, 16) {
		return nil, fmt.Errorf("%w (%gx%g, raster %gx%g at %g, %g faces, %g colours, %g planes)",
			invalid, width, height, cols, rows, resolution, faceCount, paintCount, planeCount)
	}
	columns, lines := int(math.Ceil(width/fillTileSize)), int(math.Ceil(height/fillTileSize))
	if columns*lines > 4e6 {
		return nil, invalid
	}
	s := &fillSheet{width: width, height: height, columns: columns, rows: lines,
		rasterColumns: int(cols), rasterRows: int(rows), resolution: resolution,
		crop: make([]sheetPlane, int(planeCount)), palette: make([]fillPaint, int(paintCount)+1),
		faces: make([]fillFace, int(faceCount)+1)}
	for i := range s.crop {
		p := sheetPlane{readNumber(), readNumber(), readNumber(), readNumber()}
		if !inRange(p.x, -1e10, 1e10) || !inRange(p.y, -1e10, 1e10) ||
			!inRange(p.z, -1e10, 1e10) || !inRange(p.level, -1e10, 1e10) {
			return nil, fmt.Errorf("%w (clip plane %d)", invalid, i)
		}
		s.crop[i] = p
	}
	for i := 1; i < len(s.palette); i++ {
		rgb, opacity, role := readNumber(), readNumber(), readNumber()
		if !integer(rgb, math.MinInt32, math.MaxInt32) || !inRange(opacity, 0, 1) || !integer(role, 0, 64) {
			return nil, fmt.Errorf("%w (paint %d with RGB %g, opacity %g, role %g)", invalid, i, rgb, opacity, role)
		}
		s.palette[i] = fillPaint{int(rgb), int(role), opacity}
	}
	var record [80]byte
	for i := 1; i < len(s.faces); i++ {
		if _, err := io.ReadFull(r, record[:]); err != nil {
			return nil, err
		}
		f := &s.faces[i]
		paint := math.Float64frombits(binary.LittleEndian.Uint64(record[72:]))
		if !integer(paint, 0, paintCount) {
			return nil, fmt.Errorf("%w (face %d with paint %g)", invalid, i, paint)
		}
		f.paint = int(paint)
		if f.paint == 0 {
			continue
		}
		for j := range f.corners {
			for k := range f.corners[j] {
				offset := 24*j + 8*k
				v := math.Float64frombits(binary.LittleEndian.Uint64(record[offset:]))
				if !inRange(v, -1e10, 1e10) {
					return nil, fmt.Errorf("%w (face %d with coordinate %g)", invalid, i, v)
				}
				f.corners[j][k] = v
			}
		}
		a, b, c := f.corners[0], f.corners[1], f.corners[2]
		bx, by, cx, cy := b[0]-a[0], b[1]-a[1], c[0]-a[0], c[1]-a[1]
		area := bx*cy - by*cx
		if math.Abs(area) < 1e-7 {
			f.paint = 0
			continue
		}
		f.minX, f.maxX = a[0]+min(0, bx, cx), a[0]+max(0, bx, cx)
		f.minY, f.maxY = a[1]+min(0, by, cy), a[1]+max(0, by, cy)
		f.far, f.near = min(a[2], b[2], c[2]), max(a[2], b[2], c[2])
		f.ux, f.uy, f.vx, f.vy = cy/area, -cx/area, -by/area, bx/area
		f.zu, f.zv = b[2]-a[2], c[2]-a[2]
	}
	s.owners = make([]uint32, s.rasterColumns*s.rasterRows)
	if err := binary.Read(r, binary.LittleEndian, s.owners); err != nil {
		return nil, err
	}
	for _, id := range s.owners {
		if id >= uint32(len(s.faces)) {
			return nil, fmt.Errorf("%w (sample with face %d)", invalid, id)
		}
	}
	if _, err := r.ReadByte(); err != io.EOF {
		return nil, fmt.Errorf("%w (unexpected trailing data)", invalid)
	}
	return s, nil
}

func tileRange(lo, hi float64, count int) (int, int) {
	return max(0, int(math.Floor(lo/fillTileSize))), min(count-1, int(math.Floor(hi/fillTileSize)))
}

func (s *fillSheet) bin(ctx context.Context, workers int) error {
	// Keep all tile memberships in one contiguous allocation.
	s.offsets = make([]int, s.columns*s.rows+1)
	for id := 1; id < len(s.faces); id++ {
		if id%2048 == 0 && ctx.Err() != nil {
			return ctx.Err()
		}
		f := &s.faces[id]
		if f.paint == 0 {
			continue
		}
		left, right := tileRange(f.minX, f.maxX, s.columns)
		top, bottom := tileRange(f.minY, f.maxY, s.rows)
		for y := top; y <= bottom; y++ {
			for x := left; x <= right; x++ {
				s.offsets[y*s.columns+x+1]++
			}
		}
	}
	for i := 1; i < len(s.offsets); i++ {
		s.offsets[i] += s.offsets[i-1]
	}
	total := s.offsets[len(s.offsets)-1]
	if total > 100_000_000 {
		return errors.New("drawing exceeds the native visibility index")
	}
	s.tileFaces = make([]uint32, total)
	next := slices.Clone(s.offsets)
	for id := 1; id < len(s.faces); id++ {
		if id%2048 == 0 && ctx.Err() != nil {
			return ctx.Err()
		}
		f := &s.faces[id]
		if f.paint == 0 {
			continue
		}
		left, right := tileRange(f.minX, f.maxX, s.columns)
		top, bottom := tileRange(f.minY, f.maxY, s.rows)
		for y := top; y <= bottom; y++ {
			for x := left; x <= right; x++ {
				tile := y*s.columns + x
				s.tileFaces[next[tile]] = uint32(id)
				next[tile]++
			}
		}
	}
	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		start := i * (len(s.offsets) - 1) / workers
		end := (i + 1) * (len(s.offsets) - 1) / workers
		wg.Add(1)
		go func() {
			defer wg.Done()
			for tile := start; tile < end && ctx.Err() == nil; tile++ {
				slices.SortFunc(s.tileFaces[s.offsets[tile]:s.offsets[tile+1]], func(a, b uint32) int {
					if s.faces[a].near > s.faces[b].near {
						return -1
					}
					if s.faces[a].near < s.faces[b].near {
						return 1
					}
					return int(a) - int(b)
				})
			}
		}()
	}
	wg.Wait()
	return ctx.Err()
}

type polygonScratch struct {
	points []sheetPoint
}

func (s *polygonScratch) clip(polygon []sheetPoint, plane sheetPlane) []sheetPoint {
	start := len(s.points)
	s.points = slices.Grow(s.points, len(polygon)+2)
	for i, a := range polygon {
		b := polygon[(i+1)%len(polygon)]
		da, db := plane.distance(a), plane.distance(b)
		if da <= clipTolerance {
			s.points = append(s.points, a)
		}
		if (da < -clipTolerance && db > clipTolerance) || (da > clipTolerance && db < -clipTolerance) {
			t := da / (da - db)
			s.points = append(s.points, sheetPoint{
				a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t, a[2] + (b[2]-a[2])*t,
			})
		}
	}
	return s.points[start:len(s.points):len(s.points)]
}

func (s *polygonScratch) trim(polygon []sheetPoint, clip []sheetPlane) []sheetPoint {
	for _, plane := range clip {
		inside := 0
		for _, point := range polygon {
			if plane.distance(point) <= clipTolerance {
				inside++
			}
		}
		if inside == len(polygon) {
			continue
		}
		if inside == 0 {
			return nil
		}
		polygon = s.clip(polygon, plane)
		if len(polygon) < 3 {
			return nil
		}
	}
	return polygon
}

func (s *polygonScratch) partition(polygon []sheetPoint, other *fillFace, priority bool) (inside []sheetPoint, outside [4][]sheetPoint, split bool) {
	a := other.corners[0]
	u, v := a[0]*other.ux+a[1]*other.uy, a[0]*other.vx+a[1]*other.vy
	dx := other.ux*other.zu + other.vx*other.zv
	dy := other.uy*other.zu + other.vy*other.zv
	bias := -1e-6
	if priority {
		bias = 1e-6
	}
	planes := [...]sheetPlane{
		{-other.ux, -other.uy, 0, -u},
		{-other.vx, -other.vy, 0, -v},
		{other.ux + other.vx, other.uy + other.vy, 0, 1 + u + v},
		{-dx, -dy, 1, a[2] - a[0]*dx - a[1]*dy + bias},
	}
	inside = polygon
	saved := len(s.points)
	for i, plane := range planes {
		lo, hi := math.Inf(1), math.Inf(-1)
		for _, point := range inside {
			d := plane.distance(point)
			lo, hi = min(lo, d), max(hi, d)
		}
		if lo >= -1e-8 {
			s.points = s.points[:saved]
			return nil, outside, false
		}
		if hi <= 1e-8 {
			continue
		}
		outside[i] = s.clip(inside, plane.reverse())
		inside = s.clip(inside, plane)
		if len(inside) < 3 {
			s.points = s.points[:saved]
			return nil, outside, false
		}
	}
	return inside, outside, true
}

type fillKey struct {
	rank, rgb int
	opacity   float64
}

type fillOutput struct {
	order []fillKey
	paths map[fillKey][]byte
}

// Match the browser's fixed-decimal SVG coordinates, including values whose
// binary representation lies just above or below the nearest decimal midpoint.
func appendFillCoordinate(out []byte, value float64) []byte {
	scaled := math.Abs(value) * 1000
	digits := int64(scaled)
	frac := scaled - float64(digits)
	if frac > .5 || (frac == .5 && math.FMA(math.Abs(value), 1000, -scaled) >= 0) {
		digits++
	}
	if value < 0 && digits != 0 {
		out = append(out, '-')
	}
	out = strconv.AppendInt(out, digits/1000, 10)
	if decimal := digits % 1000; decimal > 0 {
		out = append(out, '.', byte(decimal/100)+'0')
		if decimal %= 100; decimal > 0 {
			out = append(out, byte(decimal/10)+'0')
			if decimal %= 10; decimal > 0 {
				out = append(out, byte(decimal)+'0')
			}
		}
	}
	return out
}

func (o *fillOutput) add(polygon []sheetPoint, colour fillPaint, rank int) {
	area := 0.0
	x, y := polygon[0][0], polygon[0][1]
	for i := 1; i+1 < len(polygon); i++ {
		a, b := polygon[i], polygon[i+1]
		area += (a[0]-x)*(b[1]-y) - (a[1]-y)*(b[0]-x)
	}
	if math.Abs(area) < 1e-6 {
		return
	}
	key := fillKey{rank, colour.rgb, colour.opacity}
	path, seen := o.paths[key]
	if !seen {
		o.order = append(o.order, key)
	}
	for i := range polygon {
		command := byte('L')
		if i == 0 {
			command = 'M'
		}
		index := i
		if area < 0 {
			index = len(polygon) - 1 - i
		}
		point := polygon[index]
		path = appendFillCoordinate(append(path, command), point[0])
		path = appendFillCoordinate(append(path, ' '), point[1])
	}
	o.paths[key] = append(path, 'Z')
}

type fillWorker struct {
	sheet       *fillSheet
	done        []uint32
	stamp       uint32
	trim, split polygonScratch
}

func (w *fillWorker) paintArea(output *fillOutput, id uint32, polygon []sheetPoint, minX, maxX, minY, maxY float64) {
	s := w.sheet
	face := &s.faces[id]
	paint := s.palette[face.paint]
	w.stamp++
	w.split.points = w.split.points[:0]
	var one [1][]sheetPoint
	one[0] = polygon
	visible := one[:]
	var roles []int
	var over map[int][]uint32
	test := func(other uint32) {
		f := &s.faces[other]
		if f.paint == 0 || other == id || w.done[other] == w.stamp {
			return
		}
		w.done[other] = w.stamp
		if f.near < face.far-1e-6 || f.maxX <= minX+1e-8 || f.minX >= maxX-1e-8 ||
			f.maxY <= minY+1e-8 || f.minY >= maxY-1e-8 {
			return
		}
		pigment := s.palette[f.paint]
		if paint.role == 0 && pigment.role == 0 && pigment.rgb == paint.rgb && pigment.opacity == paint.opacity {
			return
		}
		if pigment.role != 0 && pigment.role != paint.role {
			if paint.role != 0 {
				if over == nil {
					over = make(map[int][]uint32)
				}
				if len(over[pigment.role]) == 0 {
					roles = append(roles, pigment.role)
				}
				over[pigment.role] = append(over[pigment.role], other)
			}
			return
		}
		var remaining [][]sheetPoint
		for i, piece := range visible {
			_, outside, split := w.split.partition(piece, f, other < id)
			if split {
				if remaining == nil {
					remaining = make([][]sheetPoint, 0, len(visible)+3)
					remaining = append(remaining, visible[:i]...)
				}
				for _, part := range outside {
					if len(part) != 0 {
						remaining = append(remaining, part)
					}
				}
			} else if remaining != nil {
				remaining = append(remaining, piece)
			}
		}
		if remaining != nil {
			visible = remaining
		}
	}
	if len(s.owners) != 0 {
		a, b, c := face.corners[0], face.corners[1], face.corners[2]
		x := int(math.Floor((a[0] + b[0] + c[0]) * s.resolution / 3))
		y := int(math.Floor((a[1] + b[1] + c[1]) * s.resolution / 3))
		if x >= 0 && x < s.rasterColumns && y >= 0 && y < s.rasterRows {
			test(s.owners[y*s.rasterColumns+x])
		}
	}
	left, right := tileRange(minX, maxX, s.columns)
	top, bottom := tileRange(minY, maxY, s.rows)
	for y := top; len(visible) != 0 && y <= bottom; y++ {
		for x := left; len(visible) != 0 && x <= right; x++ {
			tile := y*s.columns + x
			for _, other := range s.tileFaces[s.offsets[tile]:s.offsets[tile+1]] {
				if s.faces[other].near < face.far-1e-6 || len(visible) == 0 {
					break
				}
				test(other)
			}
		}
	}
	if len(visible) == 0 {
		return
	}
	if len(roles) == 0 {
		rank := 0
		if paint.role != 0 {
			rank = 1
		}
		for _, piece := range visible {
			output.add(piece, paint, rank)
		}
		return
	}
	type rankedPolygon struct {
		points []sheetPoint
		rank   int
	}
	ordered := make([]rankedPolygon, 0, len(visible))
	for _, piece := range visible {
		ordered = append(ordered, rankedPolygon{piece, 1})
	}
	for _, role := range roles {
		var next []rankedPolygon
		for _, item := range ordered {
			separate := [][]sheetPoint{item.points}
			for _, other := range over[role] {
				var rest [][]sheetPoint
				for _, piece := range separate {
					inside, outside, split := w.split.partition(piece, &s.faces[other], other < id)
					if !split {
						rest = append(rest, piece)
						continue
					}
					next = append(next, rankedPolygon{inside, item.rank + 1})
					for _, part := range outside {
						if len(part) != 0 {
							rest = append(rest, part)
						}
					}
				}
				separate = rest
				if len(separate) == 0 {
					break
				}
			}
			for _, part := range separate {
				next = append(next, rankedPolygon{part, item.rank})
			}
		}
		ordered = next
	}
	for _, item := range ordered {
		output.add(item.points, paint, item.rank)
	}
}

func (w *fillWorker) paintFace(output *fillOutput, id uint32) {
	s := w.sheet
	face := &s.faces[id]
	if face.paint == 0 || s.palette[face.paint].opacity == 0 {
		return
	}
	w.trim.points = w.trim.points[:0]
	polygon := w.trim.trim(face.corners[:], s.crop)
	if len(polygon) < 3 {
		return
	}
	if (face.maxX-face.minX)*(face.maxY-face.minY) <= 4*fillChunkSize*fillChunkSize {
		w.paintArea(output, id, polygon, face.minX, face.maxX, face.minY, face.maxY)
		return
	}
	saved := len(w.trim.points)
	for y := max(0, math.Floor(face.minY/fillChunkSize)*fillChunkSize); y < min(s.height, face.maxY); y += fillChunkSize {
		for x := max(0, math.Floor(face.minX/fillChunkSize)*fillChunkSize); x < min(s.width, face.maxX); x += fillChunkSize {
			w.trim.points = w.trim.points[:saved]
			clip := [...]sheetPlane{{-1, 0, 0, -x}, {1, 0, 0, x + fillChunkSize},
				{0, -1, 0, -y}, {0, 1, 0, y + fillChunkSize}}
			part := w.trim.trim(polygon, clip[:])
			if len(part) >= 3 {
				w.paintArea(output, id, part, x, x+fillChunkSize, y, y+fillChunkSize)
			}
		}
	}
}

func (s *fillSheet) paint(ctx context.Context) (*fillOutput, error) {
	workers := min(runtime.GOMAXPROCS(0), 8, max(1, len(s.faces)/5000))
	if err := s.bin(ctx, workers); err != nil {
		return nil, err
	}
	// Split work into ranges for load balancing, then merge in original face order.
	batchSize := max(1000, (len(s.faces)+workers*8-1)/(workers*8))
	batches := make([]fillOutput, (len(s.faces)-1+batchSize-1)/batchSize)
	jobs := make(chan int, len(batches))
	for index := range batches {
		jobs <- index
	}
	close(jobs)
	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			w := fillWorker{sheet: s, done: make([]uint32, len(s.faces))}
			for index := range jobs {
				output := &batches[index]
				output.paths = make(map[fillKey][]byte)
				end := min(1+(index+1)*batchSize, len(s.faces))
				for id := 1 + index*batchSize; id < end; id++ {
					if id%64 == 0 && ctx.Err() != nil {
						return
					}
					w.paintFace(output, uint32(id))
				}
			}
		}()
	}
	wg.Wait()
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	result := &fillOutput{paths: make(map[fillKey][]byte)}
	for _, batch := range batches {
		for _, key := range batch.order {
			if path, exists := result.paths[key]; exists {
				result.paths[key] = append(path, batch.paths[key]...)
			} else {
				result.order = append(result.order, key)
				result.paths[key] = batch.paths[key]
			}
		}
	}
	slices.SortStableFunc(result.order, func(a, b fillKey) int {
		if a.rank == 0 || b.rank == 0 {
			return a.rank - b.rank
		}
		return b.rank - a.rank
	})
	return result, nil
}

func (o *fillOutput) write(w http.ResponseWriter) {
	// Stream one colour at a time to avoid allocating a second full copy of the artwork.
	w.Header().Set("Content-Type", "application/json")
	encoder := json.NewEncoder(w)
	if _, err := io.WriteString(w, "["); err != nil {
		return
	}
	for i, key := range o.order {
		if i != 0 {
			if _, err := io.WriteString(w, ","); err != nil {
				return
			}
		}
		colour := strconv.FormatInt(int64(key.rgb), 16)
		colour = strings.Repeat("0", max(0, 6-len(colour))) + colour
		if err := encoder.Encode(struct {
			Fill    string  `json:"fill"`
			Opacity float64 `json:"opacity"`
			Path    string  `json:"d"`
		}{"#" + colour, key.opacity, string(o.paths[key])}); err != nil {
			return
		}
	}
	_, _ = io.WriteString(w, "]")
}

func serveNativeFills(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	sheet, err := readFillSheet(http.MaxBytesReader(w, r.Body, 400<<20))
	if err != nil {
		log.Printf("Read drawing: %v", err)
		http.Error(w, "Could not read the drawing geometry.", http.StatusBadRequest)
		return
	}
	fills, err := sheet.paint(r.Context())
	if err != nil {
		http.Error(w, "Could not resolve the drawing fills.", http.StatusUnprocessableEntity)
		return
	}
	w.Header().Set("Server-Timing", "vector-fills;dur="+strconv.FormatInt(time.Since(start).Milliseconds(), 10))
	fills.write(w)
}
