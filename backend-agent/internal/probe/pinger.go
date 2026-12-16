package probe

import (
	"math"
	"net"
	"net/url"
	"os/exec"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	probing "github.com/prometheus-community/pro-bing"
)

type MetricSnapshot struct {
	Target       string  `json:"target"`
	ResolvedIP   string  `json:"resolved_ip"`
	Protocol     string  `json:"protocol"`
	LatencyMs    float64 `json:"latency_ms"`
	AvgLatencyMs float64 `json:"avg_latency_ms"`
	JitterMs     float64 `json:"jitter_ms"`
	PacketLoss   float64 `json:"packet_loss"`
	Status       string  `json:"status"`
	Timestamp    string  `json:"timestamp"`
}

type WatchlistConfigItem struct {
	Name string `json:"name"`
	Host string `json:"host"`
}

type WatchlistItem struct {
	Name       string  `json:"name"`
	Host       string  `json:"host"`
	LatencyMs  float64 `json:"latency_ms"`
	PacketLoss float64 `json:"packet_loss"`
	Status     string  `json:"status"`
}

type WsPayload struct {
	Primary   MetricSnapshot  `json:"primary"`
	Watchlist []WatchlistItem `json:"watchlist"`
}

type Engine struct {
	mu          sync.RWMutex
	target      string
	protocol    string
	lastRTT     float64
	hasLastRTT  bool
	jitter      float64
	rttHistory  []float64
	lossHistory []bool
	windowSize  int
}

func NewEngine(defaultTarget string) *Engine {
	return &Engine{
		target:     SanitizeTarget(defaultTarget),
		protocol:   "icmp",
		windowSize: 30,
	}
}

func SanitizeTarget(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if strings.Contains(s, "://") {
		if u, err := url.Parse(s); err == nil && u.Hostname() != "" {
			return u.Hostname()
		}
	}
	if idx := strings.Index(s, "/"); idx != -1 {
		s = s[:idx]
	}
	if host, _, err := net.SplitHostPort(s); err == nil && host != "" {
		s = host
	}
	return strings.TrimSpace(s)
}

func (e *Engine) SetTarget(newTarget string) {
	cleaned := SanitizeTarget(newTarget)
	if cleaned == "" {
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()

	e.target = cleaned
	e.resetStatsLocked()
}

func (e *Engine) SetProtocol(proto string) {
	p := strings.ToLower(strings.TrimSpace(proto))
	if p != "icmp" && p != "tcp" {
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.protocol != p {
		e.protocol = p
		e.resetStatsLocked()
	}
}

func (e *Engine) resetStatsLocked() {
	e.lastRTT = 0
	e.hasLastRTT = false
	e.jitter = 0
	e.rttHistory = nil
	e.lossHistory = nil
}

func (e *Engine) GetTarget() string {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.target
}

func (e *Engine) GetProtocol() string {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.protocol
}

func (e *Engine) ProbeOnce() MetricSnapshot {
	target := e.GetTarget()
	proto := e.GetProtocol()
	now := time.Now().UTC().Format(time.RFC3339)

	if proto == "tcp" {
		return e.probeTCP(target, now)
	}
	return e.probeICMP(target, now)
}

func (e *Engine) probeICMP(target, now string) MetricSnapshot {
	pinger, err := probing.NewPinger(target)
	if err != nil {
		e.recordLoss()
		return MetricSnapshot{
			Target:     target,
			Protocol:   "icmp",
			LatencyMs:  -1,
			PacketLoss: e.calcPacketLoss(),
			Status:     "down",
			Timestamp:  now,
		}
	}

	pinger.Count = 1
	pinger.Timeout = 900 * time.Millisecond
	pinger.SetPrivileged(true)

	if err := pinger.Run(); err != nil {
		e.recordLoss()
		return MetricSnapshot{
			Target:     target,
			Protocol:   "icmp",
			LatencyMs:  -1,
			PacketLoss: e.calcPacketLoss(),
			Status:     "down",
			Timestamp:  now,
		}
	}

	stats := pinger.Statistics()
	resolvedIP := ""
	if stats.IPAddr != nil {
		resolvedIP = stats.IPAddr.String()
	}

	if stats.PacketsRecv == 0 {
		return e.buildDownSnapshot(target, resolvedIP, "icmp", now)
	}

	rttMs := float64(stats.AvgRtt.Microseconds()) / 1000.0
	return e.buildSuccessSnapshot(target, resolvedIP, "icmp", rttMs, now)
}

func (e *Engine) probeTCP(target, now string) MetricSnapshot {
	ipAddr, err := net.ResolveIPAddr("ip4", target)
	if err != nil {
		e.recordLoss()
		return MetricSnapshot{
			Target:     target,
			Protocol:   "tcp",
			LatencyMs:  -1,
			PacketLoss: e.calcPacketLoss(),
			Status:     "down",
			Timestamp:  now,
		}
	}

	resolvedIP := ipAddr.String()
	address := net.JoinHostPort(resolvedIP, "443")

	start := time.Now()
	conn, err := net.DialTimeout("tcp", address, 900*time.Millisecond)
	elapsed := time.Since(start)

	if err != nil {
		return e.buildDownSnapshot(target, resolvedIP, "tcp", now)
	}
	conn.Close()

	rttMs := float64(elapsed.Microseconds()) / 1000.0
	return e.buildSuccessSnapshot(target, resolvedIP, "tcp", rttMs, now)
}

func (e *Engine) buildDownSnapshot(target, resolvedIP, proto, now string) MetricSnapshot {
	e.mu.Lock()
	defer e.mu.Unlock()

	e.appendLossLocked(false)
	return MetricSnapshot{
		Target:       target,
		ResolvedIP:   resolvedIP,
		Protocol:     proto,
		LatencyMs:    -1,
		AvgLatencyMs: e.calcAvgRTTLocked(),
		JitterMs:     round2(e.jitter),
		PacketLoss:   e.calcPacketLossLocked(),
		Status:       "down",
		Timestamp:    now,
	}
}

func (e *Engine) buildSuccessSnapshot(target, resolvedIP, proto string, rttMs float64, now string) MetricSnapshot {
	e.mu.Lock()
	defer e.mu.Unlock()

	e.appendLossLocked(true)
	e.appendRTTLocked(rttMs)

	if e.hasLastRTT {
		diff := math.Abs(rttMs - e.lastRTT)
		e.jitter += (diff - e.jitter) / 16.0
	}
	e.lastRTT = rttMs
	e.hasLastRTT = true

	loss := e.calcPacketLossLocked()
	avg := e.calcAvgRTTLocked()

	status := "optimal"
	if loss > 2.0 || rttMs > 150.0 || e.jitter > 25.0 {
		status = "degraded"
	}

	return MetricSnapshot{
		Target:       target,
		ResolvedIP:   resolvedIP,
		Protocol:     proto,
		LatencyMs:    round2(rttMs),
		AvgLatencyMs: avg,
		JitterMs:     round2(e.jitter),
		PacketLoss:   loss,
		Status:       status,
		Timestamp:    now,
	}
}

func (e *Engine) recordLoss() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.appendLossLocked(false)
}

func (e *Engine) appendLossLocked(received bool) {
	e.lossHistory = append(e.lossHistory, received)
	if len(e.lossHistory) > e.windowSize {
		e.lossHistory = e.lossHistory[1:]
	}
}

func (e *Engine) appendRTTLocked(rtt float64) {
	e.rttHistory = append(e.rttHistory, rtt)
	if len(e.rttHistory) > e.windowSize {
		e.rttHistory = e.rttHistory[1:]
	}
}

func (e *Engine) calcPacketLoss() float64 {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.calcPacketLossLocked()
}

func (e *Engine) calcPacketLossLocked() float64 {
	if len(e.lossHistory) == 0 {
		return 0
	}
	lost := 0
	for _, ok := range e.lossHistory {
		if !ok {
			lost++
		}
	}
	return round2((float64(lost) / float64(len(e.lossHistory))) * 100.0)
}

func (e *Engine) calcAvgRTTLocked() float64 {
	if len(e.rttHistory) == 0 {
		return 0
	}
	sum := 0.0
	for _, v := range e.rttHistory {
		sum += v
	}
	return round2(sum / float64(len(e.rttHistory)))
}

func round2(val float64) float64 {
	return math.Round(val*100) / 100
}

type watchlistNode struct {
	name   string
	engine *Engine
}

type Watchlist struct {
	mu    sync.RWMutex
	nodes []watchlistNode
}

func defaultWatchlistNodes() []watchlistNode {
	gateway := detectDefaultGateway()
	return []watchlistNode{
		{name: "Gateway Local", engine: NewEngine(gateway)},
		{name: "Cloudflare Anycast", engine: NewEngine("1.1.1.1")},
		{name: "Google DNS", engine: NewEngine("8.8.8.8")},
		{name: "AWS US-East", engine: NewEngine("dynamodb.us-east-1.amazonaws.com")},
	}
}

func NewWatchlist() *Watchlist {
	return &Watchlist{
		nodes: defaultWatchlistNodes(),
	}
}

func (w *Watchlist) SetNodes(items []WatchlistConfigItem) {
	if len(items) == 0 {
		return
	}

	var updated []watchlistNode
	for _, item := range items {
		host := SanitizeTarget(item.Host)
		if host == "" {
			continue
		}
		name := strings.TrimSpace(item.Name)
		if name == "" {
			name = host
		}
		updated = append(updated, watchlistNode{
			name:   name,
			engine: NewEngine(host),
		})
	}

	if len(updated) == 0 {
		return
	}

	w.mu.Lock()
	defer w.mu.Unlock()
	w.nodes = updated
}

func (w *Watchlist) ResetDefaults() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.nodes = defaultWatchlistNodes()
}

func (w *Watchlist) ProbeAll() []WatchlistItem {
	w.mu.RLock()
	snapshotNodes := make([]watchlistNode, len(w.nodes))
	copy(snapshotNodes, w.nodes)
	w.mu.RUnlock()

	results := make([]WatchlistItem, len(snapshotNodes))
	var wg sync.WaitGroup

	for i, node := range snapshotNodes {
		wg.Add(1)
		go func(idx int, n watchlistNode) {
			defer wg.Done()
			snap := n.engine.ProbeOnce()
			results[idx] = WatchlistItem{
				Name:       n.name,
				Host:       snap.Target,
				LatencyMs:  snap.LatencyMs,
				PacketLoss: snap.PacketLoss,
				Status:     snap.Status,
			}
		}(i, node)
	}

	wg.Wait()
	return results
}

func detectDefaultGateway() string {
	if runtime.GOOS == "windows" {
		out, err := exec.Command("cmd", "/C", "route print 0.0.0.0").Output()
		if err == nil {
			re := regexp.MustCompile(`0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})`)
			if m := re.FindStringSubmatch(string(out)); len(m) > 1 {
				return m[1]
			}
		}
		return "192.168.1.1"
	}

	out, err := exec.Command("ip", "route").Output()
	if err == nil {
		re := regexp.MustCompile(`default via (\d{1,3}(?:\.\d{1,3}){3})`)
		if m := re.FindStringSubmatch(string(out)); len(m) > 1 {
			return m[1]
		}
	}
	return "192.168.100.1"
}
