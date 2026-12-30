package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

type ExecutorInput struct {
	ID          int    `json:"id"`
	AppName     string `json:"appname"`
	Title       string `json:"title"`
	AddressType int    `json:"addressType"`
	AddressList string `json:"addressList"`
}

type ExecutorHealthResult struct {
	Healthy        bool             `json:"healthy"`
	Executor       *xxljob.JobGroup `json:"executor,omitempty"`
	OnlineCount    int              `json:"onlineCount"`
	MinOnlineNodes int              `json:"minOnlineNodes"`
	Addresses      []string         `json:"addresses"`
	CheckedAt      string           `json:"checkedAt"`
	Message        string           `json:"message"`
}

func (s *Service) ListExecutors(ctx context.Context, appname, title string, start, length int) (xxljob.PageResult[xxljob.JobGroup], *xxljob.APIError) {
	if start < 0 {
		start = 0
	}
	if length <= 0 {
		length = 50
	}
	if length > 500 {
		length = 500
	}

	form := url.Values{}
	form.Set("start", strconv.Itoa(start))
	form.Set("length", strconv.Itoa(length))
	form.Set("appname", strings.TrimSpace(appname))
	form.Set("title", strings.TrimSpace(title))

	raw, err := s.client.PostForm(ctx, "/jobgroup/pageList", form)
	if err != nil {
		return xxljob.PageResult[xxljob.JobGroup]{}, err
	}
	var page xxljob.PageResponse[xxljob.JobGroup]
	if uErr := json.Unmarshal(raw, &page); uErr != nil {
		return xxljob.PageResult[xxljob.JobGroup]{}, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析执行器列表失败", uErr.Error())
	}
	items := page.Data
	if items == nil {
		items = []xxljob.JobGroup{}
	}
	for i := range items {
		items[i].Normalize()
	}
	total := page.RecordsFiltered
	if total == 0 && len(items) > 0 {
		total = page.RecordsTotal
	}
	if total == 0 && len(items) > 0 {
		total = len(items)
	}
	return xxljob.PageResult[xxljob.JobGroup]{
		Items: items,
		Total: total,
		Start: start,
		Limit: length,
	}, nil
}

func (s *Service) GetExecutor(ctx context.Context, id int) (*xxljob.JobGroup, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "执行器 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.Itoa(id))

	env, err := s.client.PostFormEnvelope(ctx, "/jobgroup/loadById", form)
	if err != nil {
		return nil, err
	}
	payload := env.Payload()
	if len(payload) == 0 {
		return nil, xxljob.NewError(xxljob.ErrNotFound, fmt.Sprintf("未找到执行器 ID=%d", id))
	}
	var group xxljob.JobGroup
	if uErr := json.Unmarshal(payload, &group); uErr != nil {
		return nil, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析执行器详情失败", uErr.Error())
	}
	if group.ID == 0 {
		return nil, xxljob.NewError(xxljob.ErrNotFound, fmt.Sprintf("未找到执行器 ID=%d", id))
	}
	group.Normalize()
	return &group, nil
}

func (s *Service) CreateExecutor(ctx context.Context, in ExecutorInput) (map[string]any, *xxljob.APIError) {
	appname := strings.TrimSpace(in.AppName)
	title := strings.TrimSpace(in.Title)
	if appname == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "AppName 不能为空")
	}
	if title == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "执行器名称不能为空")
	}
	if in.AddressType != 0 && in.AddressType != 1 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "注册方式仅支持 0（自动注册）或 1（手动录入）")
	}
	if in.AddressType == 1 && strings.TrimSpace(in.AddressList) == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "手动录入模式下机器地址列表不能为空")
	}

	form := url.Values{}
	form.Set("appname", appname)
	form.Set("title", title)
	form.Set("addressType", strconv.Itoa(in.AddressType))
	form.Set("addressList", strings.TrimSpace(in.AddressList))

	if _, err := s.client.PostFormEnvelope(ctx, "/jobgroup/save", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "appname": appname, "title": title}, nil
}

func (s *Service) UpdateExecutor(ctx context.Context, in ExecutorInput) (map[string]any, *xxljob.APIError) {
	if in.ID <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "执行器 ID 必须大于 0")
	}
	existing, loadErr := s.GetExecutor(ctx, in.ID)
	if loadErr == nil && existing != nil {
		if strings.TrimSpace(in.AppName) == "" {
			in.AppName = existing.AppName
		}
		if strings.TrimSpace(in.Title) == "" {
			in.Title = existing.Title
		}
		if in.AddressType == 1 && strings.TrimSpace(in.AddressList) == "" {
			in.AddressList = existing.AddressList
		}
	}

	appname := strings.TrimSpace(in.AppName)
	title := strings.TrimSpace(in.Title)
	if appname == "" || title == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "AppName 和执行器名称不能为空")
	}

	form := url.Values{}
	form.Set("id", strconv.Itoa(in.ID))
	form.Set("appname", appname)
	form.Set("title", title)
	form.Set("addressType", strconv.Itoa(in.AddressType))
	form.Set("addressList", strings.TrimSpace(in.AddressList))

	if _, err := s.client.PostFormEnvelope(ctx, "/jobgroup/update", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": in.ID, "appname": appname, "title": title}, nil
}

func (s *Service) DeleteExecutor(ctx context.Context, id int) (map[string]any, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "执行器 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.Itoa(id))

	if _, err := s.client.PostFormEnvelope(ctx, "/jobgroup/remove", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id}, nil
}

// CheckExecutorHealth is an orchestration gate primitive used before or after
// service deployment to verify that an executor has enough online nodes.
func (s *Service) CheckExecutorHealth(ctx context.Context, appname string, id int, minOnlineNodes int) (ExecutorHealthResult, *xxljob.APIError) {
	if minOnlineNodes <= 0 {
		minOnlineNodes = 1
	}
	checkedAt := time.Now().Format("2006-01-02 15:04:05")
	trimmedApp := strings.TrimSpace(appname)

	var exec *xxljob.JobGroup
	if id > 0 {
		found, err := s.GetExecutor(ctx, id)
		if err != nil {
			return ExecutorHealthResult{}, err
		}
		exec = found
	} else if trimmedApp != "" {
		res, err := s.ListExecutors(ctx, trimmedApp, "", 0, 100)
		if err != nil {
			return ExecutorHealthResult{}, err
		}
		for i := range res.Items {
			if res.Items[i].AppName == trimmedApp {
				candidate := res.Items[i]
				exec = &candidate
				break
			}
		}
		if exec == nil {
			return ExecutorHealthResult{
				Healthy:        false,
				OnlineCount:    0,
				MinOnlineNodes: minOnlineNodes,
				Addresses:      []string{},
				CheckedAt:      checkedAt,
				Message:        fmt.Sprintf("未找到 AppName 为 %q 的执行器", trimmedApp),
			}, nil
		}
	} else {
		return ExecutorHealthResult{}, xxljob.NewError(xxljob.ErrInvalidParams, "请提供 appname 或 executor id")
	}

	exec.Normalize()
	healthy := exec.OnlineCount >= minOnlineNodes
	msg := fmt.Sprintf("执行器 %s (%s) 在线节点 %d/%d（达标）", exec.Title, exec.AppName, exec.OnlineCount, minOnlineNodes)
	if !healthy {
		msg = fmt.Sprintf("执行器 %s (%s) 在线节点不足：%d/%d", exec.Title, exec.AppName, exec.OnlineCount, minOnlineNodes)
	}
	return ExecutorHealthResult{
		Healthy:        healthy,
		Executor:       exec,
		OnlineCount:    exec.OnlineCount,
		MinOnlineNodes: minOnlineNodes,
		Addresses:      exec.RegistryList,
		CheckedAt:      checkedAt,
		Message:        msg,
	}, nil
}
