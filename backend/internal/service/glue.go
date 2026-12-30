package service

import (
	"context"
	"net/url"
	"strconv"
	"strings"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

// GetGlueCode reads the current GLUE source/remark from pure JSON jobinfo
// (works reliably on XXL-JOB 2.4.0 without brittle HTML scraping).
func (s *Service) GetGlueCode(ctx context.Context, jobID int, jobGroup int) (xxljob.GlueCodeInfo, *xxljob.APIError) {
	if jobID <= 0 {
		return xxljob.GlueCodeInfo{}, xxljob.NewError(xxljob.ErrInvalidParams, "任务 ID 必须大于 0")
	}
	job, err := s.FindJobByID(ctx, jobID, jobGroup)
	if err != nil {
		return xxljob.GlueCodeInfo{}, err
	}
	return xxljob.GlueCodeInfo{
		JobID:          job.ID,
		JobDesc:        job.JobDesc,
		GlueType:       job.GlueType,
		GlueSource:     job.GlueSource,
		GlueRemark:     job.GlueRemark,
		GlueUpdatetime: job.GlueUpdatetime,
	}, nil
}

func (s *Service) SaveGlueCode(ctx context.Context, jobID int, glueSource, glueRemark string) (map[string]any, *xxljob.APIError) {
	if jobID <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务 ID 必须大于 0")
	}
	remark := strings.TrimSpace(glueRemark)
	if remark == "" {
		remark = "Update via DBX XXL-JOB plugin"
	}

	form := url.Values{}
	form.Set("id", strconv.Itoa(jobID))
	form.Set("glueSource", glueSource)
	form.Set("glueRemark", remark)

	if _, err := s.client.PostFormEnvelope(ctx, "/jobcode/save", form); err != nil {
		return nil, err
	}
	return map[string]any{
		"success":    true,
		"jobId":      jobID,
		"glueRemark": remark,
	}, nil
}
