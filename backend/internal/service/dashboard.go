package service

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

func (s *Service) ChartInfo(ctx context.Context, startDate, endDate string) (xxljob.ChartInfo, *xxljob.APIError) {
	now := time.Now()
	if strings.TrimSpace(startDate) == "" {
		startDate = now.AddDate(0, 0, -6).Format("2006-01-02") + " 00:00:00"
	}
	if strings.TrimSpace(endDate) == "" {
		endDate = now.Format("2006-01-02") + " 23:59:59"
	}

	form := url.Values{}
	form.Set("startDate", normalizeRangeBound(startDate, false))
	form.Set("endDate", normalizeRangeBound(endDate, true))

	env, err := s.client.PostFormEnvelope(ctx, "/chartInfo", form)
	if err != nil {
		return xxljob.ChartInfo{}, err
	}
	payload := env.Payload()
	if len(payload) == 0 {
		return xxljob.ChartInfo{}, nil
	}
	var chart xxljob.ChartInfo
	if uErr := json.Unmarshal(payload, &chart); uErr != nil {
		return xxljob.ChartInfo{}, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析调度趋势报表失败", uErr.Error())
	}
	if chart.TriggerDayList == nil {
		chart.TriggerDayList = []string{}
	}
	if chart.TriggerDayCountRunningList == nil {
		chart.TriggerDayCountRunningList = []int{}
	}
	if chart.TriggerDayCountSucList == nil {
		chart.TriggerDayCountSucList = []int{}
	}
	if chart.TriggerDayCountFailList == nil {
		chart.TriggerDayCountFailList = []int{}
	}
	return chart, nil
}

func normalizeRangeBound(raw string, endOfDay bool) string {
	s := strings.TrimSpace(raw)
	if len(s) == 10 {
		if endOfDay {
			return s + " 23:59:59"
		}
		return s + " 00:00:00"
	}
	return s
}

func (s *Service) Overview(ctx context.Context, startDate, endDate string, skipLogs bool) (xxljob.DashboardOverview, *xxljob.APIError) {
	out := xxljob.DashboardOverview{
		Executors:   []xxljob.JobGroup{},
		RunningLogs: []xxljob.JobLog{},
		FailedLogs:  []xxljob.JobLog{},
	}

	var mu sync.Mutex
	addErr := func(label string, err *xxljob.APIError) {
		if err == nil {
			return
		}
		mu.Lock()
		out.PartialErrors = append(out.PartialErrors, label+": "+err.Error())
		mu.Unlock()
	}

	var wg sync.WaitGroup
	wg.Add(4)
	if !skipLogs {
		wg.Add(2)
	}

	go func() {
		defer wg.Done()
		res, err := s.ListExecutors(ctx, "", "", 0, 200)
		if err != nil {
			addErr("executors", err)
			return
		}
		mu.Lock()
		out.Executors = res.Items
		out.ExecutorTotal = res.Total
		for _, g := range res.Items {
			if g.OnlineCount > 0 {
				out.OnlineExecutorCount++
				out.TotalOnlineNodes += g.OnlineCount
			} else {
				out.OfflineExecutorCount++
			}
		}
		mu.Unlock()
	}()

	go func() {
		defer wg.Done()
		all := -1
		res, err := s.ListJobs(ctx, JobFilter{TriggerStatus: &all, Start: 0, Length: 1})
		if err != nil {
			addErr("jobs_total", err)
			return
		}
		mu.Lock()
		out.JobTotal = res.Total
		mu.Unlock()
	}()

	go func() {
		defer wg.Done()
		running := 1
		res, err := s.ListJobs(ctx, JobFilter{TriggerStatus: &running, Start: 0, Length: 1})
		if err != nil {
			addErr("jobs_running", err)
			return
		}
		mu.Lock()
		out.JobRunningCount = res.Total
		mu.Unlock()
	}()

	go func() {
		defer wg.Done()
		chart, err := s.ChartInfo(ctx, startDate, endDate)
		if err != nil {
			addErr("chartInfo", err)
			return
		}
		mu.Lock()
		out.Chart = chart
		mu.Unlock()
	}()

	if !skipLogs {
		// Narrow recent log windows so MySQL uses I_trigger_time and scans far fewer
		// rows on high-volume clusters (especially for status=3 which often returns 0 rows).
		now := time.Now()
		endBound := now.Add(5 * time.Minute).Format("2006-01-02 15:04:05")
		runningRange := fmt.Sprintf("%s - %s", now.Add(-1*time.Hour).Format("2006-01-02 15:04:05"), endBound)
		failedRange := fmt.Sprintf("%s - %s", now.Add(-6*time.Hour).Format("2006-01-02 15:04:05"), endBound)

		go func() {
			defer wg.Done()
			res, err := s.ListLogs(ctx, LogFilter{LogStatus: 3, FilterTime: runningRange, Start: 0, Length: 10})
			if err != nil {
				addErr("running_logs", err)
				return
			}
			mu.Lock()
			out.RunningLogs = res.Items
			mu.Unlock()
		}()

		go func() {
			defer wg.Done()
			res, err := s.ListLogs(ctx, LogFilter{LogStatus: 2, FilterTime: failedRange, Start: 0, Length: 10})
			if err != nil {
				addErr("failed_logs", err)
				return
			}
			mu.Lock()
			out.FailedLogs = res.Items
			mu.Unlock()
		}()
	}

	wg.Wait()

	out.JobStoppedCount = out.JobTotal - out.JobRunningCount
	if out.JobStoppedCount < 0 {
		out.JobStoppedCount = 0
	}

	finished := out.Chart.TriggerCountSucTotal + out.Chart.TriggerCountFailTotal
	if finished > 0 {
		out.SuccessRatePct = math.Round(float64(out.Chart.TriggerCountSucTotal)*1000/float64(finished)) / 10
	}

	return out, nil
}
