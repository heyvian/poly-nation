package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
)

func TestNativeFillsKeepFadedForegroundOpaqueToGeometry(t *testing.T) {
	for _, fade := range []float64{.74, 0} {
		// Two coincident triangles followed by an unobstructed third face. The
		// front triangle should mask the rear one at both fill strengths.
		values := []float64{100, 100, 0, 0, 0, 3, 2, 0,
			0xcc4422, 1, 0, 0x247071, fade, 0,
			10, 10, 0, 50, 10, 0, 10, 50, 0, 1,
			10, 10, 1, 50, 10, 1, 10, 50, 1, 2,
			55, 10, 0, 95, 10, 0, 55, 50, 0, 1}
		var request bytes.Buffer
		if err := binary.Write(&request, binary.LittleEndian, values); err != nil {
			t.Fatal(err)
		}
		record := httptest.NewRecorder()
		serveNativeFills(record, httptest.NewRequest(http.MethodPost, "/__drawing_fills", &request))
		if record.Code != http.StatusOK {
			t.Fatalf("HTTP %d: %s", record.Code, record.Body.String())
		}
		type fill struct {
			Fill    string
			Opacity float64
			Path    string `json:"d"`
		}
		var got []fill
		if err := json.Unmarshal(record.Body.Bytes(), &got); err != nil {
			t.Fatal(err)
		}
		want := []fill{{"#cc4422", 1, "M55 10L95 10L55 50Z"}}
		if fade != 0 {
			want = append([]fill{{"#247071", fade, "M10 10L50 10L10 50Z"}}, want...)
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("opacity %v: got %#v, want %#v", fade, got, want)
		}
	}
}
