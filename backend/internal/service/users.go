package service

import (
	"context"
	"encoding/json"
	"net/url"
	"strconv"
	"strings"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

type UserInput struct {
	ID         int    `json:"id"`
	Username   string `json:"username"`
	Password   string `json:"password"`
	Role       int    `json:"role"` // 0=normal, 1=admin
	Permission string `json:"permission"`
}

func (s *Service) ListUsers(ctx context.Context, username string, role int, start, length int) (xxljob.PageResult[xxljob.JobUser], *xxljob.APIError) {
	if start < 0 {
		start = 0
	}
	if length <= 0 {
		length = 50
	}
	if length > 200 {
		length = 200
	}
	if role != 0 && role != 1 {
		role = -1
	}

	form := url.Values{}
	form.Set("username", strings.TrimSpace(username))
	form.Set("role", strconv.Itoa(role))
	form.Set("start", strconv.Itoa(start))
	form.Set("length", strconv.Itoa(length))

	raw, err := s.client.PostForm(ctx, "/user/pageList", form)
	if err != nil {
		return xxljob.PageResult[xxljob.JobUser]{}, err
	}

	// Non-admin accounts in XXL-JOB receive either HTTP 403/500 or ReturnT code=500 with permission error.
	var env xxljob.Envelope
	if json.Unmarshal(raw, &env) == nil && env.Code != 0 && env.Code != 200 {
		msg := strings.TrimSpace(env.Msg)
		if msg == "" {
			msg = "当前账号无权访问用户管理（仅管理员可操作）"
		}
		return xxljob.PageResult[xxljob.JobUser]{}, xxljob.NewError(xxljob.ErrPermission, msg)
	}

	var page xxljob.PageResponse[xxljob.JobUser]
	if uErr := json.Unmarshal(raw, &page); uErr != nil {
		return xxljob.PageResult[xxljob.JobUser]{}, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析用户列表失败", uErr.Error())
	}
	items := page.Data
	if items == nil {
		items = []xxljob.JobUser{}
	}
	total := page.RecordsFiltered
	if total == 0 && len(items) > 0 {
		total = page.RecordsTotal
	}
	if total == 0 && len(items) > 0 {
		total = len(items)
	}
	return xxljob.PageResult[xxljob.JobUser]{
		Items: items,
		Total: total,
		Start: start,
		Limit: length,
	}, nil
}

func (s *Service) CreateUser(ctx context.Context, in UserInput) (map[string]any, *xxljob.APIError) {
	username := strings.TrimSpace(in.Username)
	if username == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "用户名不能为空")
	}
	if strings.TrimSpace(in.Password) == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "新建用户时密码不能为空")
	}
	form := url.Values{}
	form.Set("username", username)
	form.Set("password", in.Password)
	form.Set("role", strconv.Itoa(in.Role))
	if in.Role == 0 {
		form.Set("permission", strings.TrimSpace(in.Permission))
	}
	if _, err := s.client.PostFormEnvelope(ctx, "/user/add", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "username": username}, nil
}

func (s *Service) UpdateUser(ctx context.Context, in UserInput) (map[string]any, *xxljob.APIError) {
	if in.ID <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "用户 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.Itoa(in.ID))
	if strings.TrimSpace(in.Username) != "" {
		form.Set("username", strings.TrimSpace(in.Username))
	}
	if in.Password != "" {
		form.Set("password", in.Password)
	}
	form.Set("role", strconv.Itoa(in.Role))
	if in.Role == 0 {
		form.Set("permission", strings.TrimSpace(in.Permission))
	}
	if _, err := s.client.PostFormEnvelope(ctx, "/user/update", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": in.ID}, nil
}

func (s *Service) DeleteUser(ctx context.Context, id int) (map[string]any, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "用户 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.Itoa(id))
	if _, err := s.client.PostFormEnvelope(ctx, "/user/remove", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id}, nil
}
