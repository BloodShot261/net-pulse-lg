package main

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"
	"time"

	"net-pulse-lg/backend-agent/internal/probe"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

type ControlMessage struct {
	Target         string                      `json:"target"`
	Protocol       string                      `json:"protocol"`
	Watchlist      []probe.WatchlistConfigItem `json:"watchlist"`
	ResetWatchlist bool                        `json:"reset_watchlist"`
}

func enableCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
}

func main() {
	engine := probe.NewEngine("1.1.1.1")
	watchlist := probe.NewWatchlist()
	go probe.GetOriginNode()

	http.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		enableCORS(w)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{
			"status":   "online",
			"target":   engine.GetTarget(),
			"protocol": engine.GetProtocol(),
		})
	})

	http.HandleFunc("/api/trace", func(w http.ResponseWriter, r *http.Request) {
		enableCORS(w)
		if r.Method == http.MethodOptions {
			return
		}

		target := r.URL.Query().Get("target")
		if target == "" {
			target = engine.GetTarget()
		}

		log.Printf("Ejecutando Looking Glass Traceroute hacia: %s\n", target)
		result, err := probe.RunTraceroute(target)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(result)
	})

	http.HandleFunc("/ws", func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			log.Println("Error al actualizar a WebSocket:", err)
			return
		}
		defer conn.Close()

		log.Printf("Cliente conectado: %s | Objetivo: %s (%s)\n", r.RemoteAddr, engine.GetTarget(), engine.GetProtocol())

		var writeMu sync.Mutex
		done := make(chan struct{})

		go func() {
			defer close(done)
			for {
				_, msg, err := conn.ReadMessage()
				if err != nil {
					return
				}
				var ctrl ControlMessage
				if err := json.Unmarshal(msg, &ctrl); err == nil {
					if ctrl.Target != "" {
						log.Printf("Cambiando objetivo a: %s\n", ctrl.Target)
						engine.SetTarget(ctrl.Target)
					}
					if ctrl.Protocol != "" {
						log.Printf("Cambiando protocolo a: %s\n", ctrl.Protocol)
						engine.SetProtocol(ctrl.Protocol)
					}
					if len(ctrl.Watchlist) > 0 {
						log.Printf("Actualizando Watchlist (%d nodos)\n", len(ctrl.Watchlist))
						watchlist.SetNodes(ctrl.Watchlist)
					}
					if ctrl.ResetWatchlist {
						log.Println("Restaurando Watchlist por defecto")
						watchlist.ResetDefaults()
					}
				}
			}
		}()

		ticker := time.NewTicker(1 * time.Second)
		defer ticker.Stop()

		for {
			select {
			case <-done:
				log.Printf("Cliente desconectado: %s\n", r.RemoteAddr)
				return
			case <-ticker.C:
				var primarySnap probe.MetricSnapshot
				var wlItems []probe.WatchlistItem

				var wg sync.WaitGroup
				wg.Add(2)
				go func() {
					defer wg.Done()
					primarySnap = engine.ProbeOnce()
				}()
				go func() {
					defer wg.Done()
					wlItems = watchlist.ProbeAll()
				}()
				wg.Wait()

				payload := probe.WsPayload{
					Primary:   primarySnap,
					Watchlist: wlItems,
				}

				writeMu.Lock()
				err := conn.WriteJSON(payload)
				writeMu.Unlock()
				if err != nil {
					return
				}
			}
		}
	})

	addr := ":8080"
	log.Printf("Agente de telemetría corriendo en http://localhost%s (WS: /ws | Trace: /api/trace)\n", addr)
	if err := http.ListenAndServe(addr, nil); err != nil {
		log.Fatal(err)
	}
}
